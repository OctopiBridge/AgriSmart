import json
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from flask import Flask

import cloud.readings as readings
import thresholds_alerts
import cloud.db as db
from cloud.db import DEFAULT_THRESHOLDS, SAMPLE_THRESHOLD_OVERRIDES


class ThresholdScopeTests(unittest.TestCase):
    def setUp(self):
        self.uri = f'file:threshold_scopes_{uuid4().hex}?mode=memory&cache=shared'
        self.keepalive = sqlite3.connect(self.uri, uri=True)
        self.keepalive.row_factory = sqlite3.Row
        self.keepalive.executescript('''
            CREATE TABLE thresholds (
                id INTEGER PRIMARY KEY AUTOINCREMENT, scope_kind TEXT NOT NULL,
                scope_target TEXT NOT NULL, config_json TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(scope_kind, scope_target)
            );
            CREATE TABLE app_settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT);
            CREATE TABLE alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_type TEXT NOT NULL,
                field_name TEXT NOT NULL, category TEXT NOT NULL, severity TEXT NOT NULL,
                message TEXT NOT NULL, value REAL, threshold_value REAL
            );
            CREATE TABLE sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_type TEXT NOT NULL,
                field_name TEXT NOT NULL, value REAL NOT NULL, source TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, device_id TEXT, metric_key TEXT
            );
            CREATE TABLE fields (name TEXT PRIMARY KEY);
            CREATE TABLE device_types (id TEXT PRIMARY KEY, fields_json TEXT NOT NULL, readings_json TEXT NOT NULL);
            CREATE TABLE devices (
                id TEXT PRIMARY KEY, type_id TEXT NOT NULL, field TEXT NOT NULL, status TEXT NOT NULL,
                readings_json TEXT NOT NULL, history_json TEXT NOT NULL, last_seen TEXT NOT NULL, updated_at TEXT
            );
            CREATE TABLE operations_state (
                id INTEGER PRIMARY KEY, tank INTEGER NOT NULL, light INTEGER NOT NULL,
                alarm_status TEXT NOT NULL, fields_json TEXT NOT NULL, updated_at TEXT
            );
            CREATE TABLE operations_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT, field_name TEXT, operation_type TEXT,
                mode TEXT, start_time TEXT, end_time TEXT, duration TEXT,
                performed_by TEXT, status TEXT, notes TEXT, created_at TEXT
            );
        ''')
        self.keepalive.execute(
            "INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES ('defaults', '', ?)",
            (json.dumps(DEFAULT_THRESHOLDS),),
        )
        self.keepalive.execute("INSERT INTO fields (name) VALUES ('North Field')")
        self.keepalive.execute(
            "INSERT INTO device_types (id, fields_json, readings_json) VALUES (?, ?, ?)",
            ('air-temperature', json.dumps(['North Field']), json.dumps([{'key': 'temperature'}])),
        )
        for device_id in ('AT-ONE', 'AT-TWO'):
            self.keepalive.execute(
                '''INSERT INTO devices (id, type_id, field, status, readings_json, history_json, last_seen)
                   VALUES (?, 'air-temperature', 'North Field', 'Active', '{}', '[]', 'before')''',
                (device_id,),
            )
        self.keepalive.commit()

        self.original_threshold_connection = thresholds_alerts.get_db_connection
        self.original_reading_connection = readings.get_db_connection
        thresholds_alerts.get_db_connection = self._connect_test_db
        readings.get_db_connection = self._connect_test_db
        app = Flask(__name__)
        app.register_blueprint(thresholds_alerts.thresholds_alerts_bp)
        app.register_blueprint(readings.readings_bp)
        self.client = app.test_client()

    def tearDown(self):
        thresholds_alerts.get_db_connection = self.original_threshold_connection
        readings.get_db_connection = self.original_reading_connection
        self.keepalive.close()

    def _connect_test_db(self):
        conn = sqlite3.connect(self.uri, uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def _put_scope(self, kind, target, values):
        self.keepalive.execute(
            '''INSERT INTO thresholds (scope_kind, scope_target, config_json)
               VALUES (?, ?, ?) ON CONFLICT(scope_kind, scope_target)
               DO UPDATE SET config_json = excluded.config_json''',
            (kind, target, json.dumps(values)),
        )
        self.keepalive.commit()

    def test_default_field_sensor_precedence_and_partial_inheritance(self):
        self._put_scope('field', 'North Field', {'tempHigh': 25, 'soilLow': 35})
        self._put_scope('sensors', 'AT-ONE', {'tempHigh': 18})
        with closing(self._connect_test_db()) as conn:
            effective = thresholds_alerts.get_effective_thresholds(conn, 'North Field', 'AT-ONE')
            other = thresholds_alerts.get_effective_thresholds(conn, 'North Field', 'AT-TWO')
            legacy = thresholds_alerts.get_effective_thresholds(conn, 'North Field')
        self.assertEqual(effective['tempHigh'], 18)
        self.assertEqual(effective['soilLow'], 35)
        self.assertEqual(effective['tempLow'], DEFAULT_THRESHOLDS['tempLow'])
        self.assertEqual(other['tempHigh'], 25)
        self.assertEqual(legacy['tempHigh'], 25)

    def test_crop_scope_is_rejected(self):
        response = self.client.put('/api/thresholds', json={
            'kind': 'crop', 'target': 'rice', 'values': {'tempHigh': 30}
        })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.keepalive.execute("SELECT COUNT(*) FROM thresholds WHERE scope_kind = 'crop'").fetchone()[0], 0)

    def test_reset_removes_crop_rows_and_reseeds_only_supported_scopes(self):
        self._put_scope('crop', 'rice', {'tempHigh': 30})
        response = self.client.post('/api/thresholds/reset', json={})
        self.assertEqual(response.status_code, 200)
        scopes = {(row['scope_kind'], row['scope_target']) for row in self.keepalive.execute(
            'SELECT scope_kind, scope_target FROM thresholds'
        )}
        self.assertTrue(scopes)
        self.assertNotIn('crop', {kind for kind, _ in scopes})
        self.assertEqual(scopes, {('defaults', '')} | {
            (kind, target)
            for kind, targets in SAMPLE_THRESHOLD_OVERRIDES.items()
            for target in targets
        })

    def test_database_initialization_removes_only_crop_rows_idempotently(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = os.path.join(directory, 'threshold_migration_test.db')
            with closing(sqlite3.connect(database_path)) as conn:
                conn.executescript('''
                    CREATE TABLE thresholds (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, scope_kind TEXT NOT NULL,
                        scope_target TEXT NOT NULL, config_json TEXT NOT NULL,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        UNIQUE(scope_kind, scope_target)
                    );
                ''')
                for kind, target, config in (
                    ('defaults', '', {'tempHigh': 40}),
                    ('crop', 'rice', {'tempHigh': 38}),
                    ('field', 'North Field', {'tempHigh': 35}),
                    ('sensors', 'AT-ONE', {'tempHigh': 30}),
                ):
                    conn.execute(
                        'INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES (?, ?, ?)',
                        (kind, target, json.dumps(config)),
                    )
                conn.commit()

            with patch.object(db, 'DATABASE', database_path):
                db.init_db()
                db.init_db()

            with closing(sqlite3.connect(database_path)) as conn:
                scopes = {(row[0], row[1]): json.loads(row[2]) for row in conn.execute(
                    'SELECT scope_kind, scope_target, config_json FROM thresholds'
                )}
            self.assertEqual(scopes, {
                ('defaults', ''): {'tempHigh': 40},
                ('field', 'North Field'): {'tempHigh': 35},
                ('sensors', 'AT-ONE'): {'tempHigh': 30},
            })

    def test_device_linked_reading_uses_its_sensor_override_for_alert_processing(self):
        self._put_scope('field', 'North Field', {'tempHigh': 25})
        self._put_scope('sensors', 'AT-ONE', {'tempHigh': 12})
        response = self.client.post('/api/readings', json={
            'device_id': 'AT-ONE', 'metric_key': 'temperature', 'value': 15, 'source': 'manual'
        })
        self.assertEqual(response.status_code, 201)
        alert = self.keepalive.execute('SELECT sensor_type, threshold_value FROM alerts').fetchone()
        self.assertEqual(tuple(alert), ('air_temperature', 12))
        self.assertEqual(self.keepalive.execute('SELECT device_id FROM sensor_readings').fetchone()[0], 'AT-ONE')
        other_response = self.client.post('/api/readings', json={
            'device_id': 'AT-TWO', 'metric_key': 'temperature', 'value': 15, 'source': 'manual'
        })
        self.assertEqual(other_response.status_code, 201)
        self.assertEqual(self.keepalive.execute('SELECT COUNT(*) FROM alerts').fetchone()[0], 1)

    def _process_motion(self, conn, field='North Field', device_id=None, created_at=None):
        if created_at is None:
            cursor = conn.execute(
                '''INSERT INTO sensor_readings (sensor_type, field_name, value, source, device_id)
                   VALUES ('motion', ?, 1, 'simulation', ?)''',
                (field, device_id),
            )
        else:
            cursor = conn.execute(
                '''INSERT INTO sensor_readings (sensor_type, field_name, value, source, device_id, created_at)
                   VALUES ('motion', ?, 1, 'simulation', ?, ?)''',
                (field, device_id, created_at),
            )
        alert_ids = readings._process_reading_events(
            conn, 'motion', field, 1, device_id=device_id, reading_id=cursor.lastrowid
        )
        conn.commit()
        return alert_ids

    def _motion_alert_count(self):
        return self.keepalive.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0]

    def test_motion_below_threshold_does_not_alert(self):
        with closing(self._connect_test_db()) as conn:
            self._process_motion(conn, device_id='AT-ONE')
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 0)

    def test_motion_threshold_reached_creates_one_alert(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(3):
                self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_custom_motion_count_of_two_alerts_on_second_reading_once(self):
        self._put_scope('defaults', '', {'motionCount': 2})
        with closing(self._connect_test_db()) as conn:
            self._process_motion(conn, device_id='AT-ONE')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 0)
            self._process_motion(conn, device_id='AT-ONE')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 1)
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_custom_one_minute_motion_window_excludes_older_readings(self):
        self._put_scope('defaults', '', {'motionWindow': 1})
        older_than_window = (datetime.now(timezone.utc) - timedelta(seconds=61)).strftime('%Y-%m-%d %H:%M:%S')
        with closing(self._connect_test_db()) as conn:
            self._process_motion(conn, device_id='AT-ONE', created_at=older_than_window)
            self._process_motion(conn, device_id='AT-ONE', created_at=older_than_window)
            self._process_motion(conn, device_id='AT-ONE')
            self._process_motion(conn, device_id='AT-ONE')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 0)
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_motion_count_above_threshold_remains_satisfied_without_duplicates(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(4):
                self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)
        alert_value = self.keepalive.execute(
            "SELECT value FROM alerts WHERE category = 'Motion'"
        ).fetchone()[0]
        self.assertGreaterEqual(alert_value, DEFAULT_THRESHOLDS['motionCount'])

    def test_repeated_readings_during_same_condition_do_not_duplicate_alert(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(3):
                self._process_motion(conn, device_id='AT-ONE')
            for _ in range(3):
                self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_new_motion_condition_alerts_after_previous_window_expires(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(3):
                self._process_motion(conn, device_id='AT-ONE')
            conn.execute(
                "UPDATE sensor_readings SET created_at = datetime('now', '-10 minutes') WHERE device_id = 'AT-ONE'"
            )
            self._process_motion(conn, device_id='AT-ONE')
            self._process_motion(conn, device_id='AT-ONE')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 1)
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 2)

    def test_motion_counts_are_isolated_between_devices(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(2):
                self._process_motion(conn, device_id='AT-ONE')
                self._process_motion(conn, device_id='AT-TWO')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 0)
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_legacy_motion_counts_are_isolated_by_field(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(2):
                self._process_motion(conn, field='Field A')
                self._process_motion(conn, field='Field B')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 0)
            self._process_motion(conn, field='Field A')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 1)
            self._process_motion(conn, field='Field B')
        self.assertEqual(self._motion_alert_count(), 2)

    def test_motion_readings_outside_window_are_excluded(self):
        with closing(self._connect_test_db()) as conn:
            for _ in range(2):
                self._process_motion(conn, device_id='AT-ONE', created_at="2000-01-01 00:00:00")
            self._process_motion(conn, device_id='AT-ONE')
            self._process_motion(conn, device_id='AT-ONE')
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM alerts WHERE category = 'Motion'").fetchone()[0], 0)
            self._process_motion(conn, device_id='AT-ONE')
        self.assertEqual(self._motion_alert_count(), 1)

    def test_light_thresholds_are_still_used(self):
        with closing(self._connect_test_db()) as conn:
            readings._process_reading_events(conn, 'light', 'North Field', 0, device_id='AT-ONE')
            light_alert = conn.execute("SELECT threshold_value FROM alerts WHERE category = 'Light'").fetchone()
        self.assertIn(light_alert['threshold_value'], (50, 500))


if __name__ == '__main__':
    unittest.main()
