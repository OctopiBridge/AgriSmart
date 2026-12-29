import json
import sqlite3
import unittest
from uuid import uuid4

from flask import Flask

import cloud.readings as readings
from cloud.db import DEFAULT_THRESHOLDS


class DeviceReadingStatusTests(unittest.TestCase):
    def setUp(self):
        self.uri = f'file:reading_status_{uuid4().hex}?mode=memory&cache=shared'
        self.keepalive = sqlite3.connect(self.uri, uri=True)
        self.keepalive.row_factory = sqlite3.Row
        self.keepalive.executescript('''
            CREATE TABLE fields (name TEXT PRIMARY KEY);
            CREATE TABLE device_types (id TEXT PRIMARY KEY, fields_json TEXT NOT NULL, readings_json TEXT NOT NULL);
            CREATE TABLE devices (
                id TEXT PRIMARY KEY, type_id TEXT NOT NULL, field TEXT NOT NULL, status TEXT NOT NULL,
                readings_json TEXT NOT NULL, history_json TEXT NOT NULL, last_seen TEXT NOT NULL,
                updated_at TEXT
            );
            CREATE TABLE sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_type TEXT NOT NULL, field_name TEXT NOT NULL,
                value REAL NOT NULL, source TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                device_id TEXT, metric_key TEXT
            );
            CREATE TABLE thresholds (scope_kind TEXT, scope_target TEXT, config_json TEXT);
            CREATE TABLE alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT, sensor_type TEXT NOT NULL, field_name TEXT NOT NULL,
                category TEXT NOT NULL, severity TEXT NOT NULL, message TEXT NOT NULL,
                value REAL, threshold_value REAL
            );
        ''')
        self.keepalive.execute("INSERT INTO fields (name) VALUES ('North Field')")
        self.keepalive.execute(
            "INSERT INTO device_types (id, fields_json, readings_json) VALUES (?, ?, ?)",
            ('soil-moisture', json.dumps(['North Field']), json.dumps([{'key': 'moisture'}])),
        )
        self.keepalive.execute(
            '''INSERT INTO devices
               (id, type_id, field, status, readings_json, history_json, last_seen, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
            ('SM-TEST', 'soil-moisture', 'North Field', 'Active',
             json.dumps({'moisture': 42}), json.dumps([{'timestamp': 'before', 'readings': {'moisture': 42}}]),
             'before', 'before'),
        )
        self.keepalive.execute(
            "INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES ('defaults', '', ?)",
            (json.dumps(DEFAULT_THRESHOLDS),),
        )
        self.keepalive.commit()

        self.original_connection_factory = readings.get_db_connection
        readings.get_db_connection = self._connect_test_db
        app = Flask(__name__)
        app.register_blueprint(readings.readings_bp)
        self.client = app.test_client()

    def tearDown(self):
        readings.get_db_connection = self.original_connection_factory
        self.keepalive.close()

    def _connect_test_db(self):
        conn = sqlite3.connect(self.uri, uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def _payload(self):
        return {
            'device_id': 'SM-TEST',
            'metric_key': 'moisture',
            'field': 'client-field-is-ignored',
            'value': 50,
            'source': 'manual',
        }

    def test_active_device_reading_is_accepted(self):
        response = self.client.post('/api/readings', json=self._payload())
        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.get_json()['success'])
        reading = self.keepalive.execute(
            'SELECT sensor_type, field_name, device_id, metric_key FROM sensor_readings'
        ).fetchone()
        self.assertEqual(tuple(reading), ('soil_moisture', 'North Field', 'SM-TEST', 'moisture'))
        device = self.keepalive.execute(
            'SELECT readings_json, history_json, last_seen FROM devices WHERE id = ?', ('SM-TEST',)
        ).fetchone()
        self.assertEqual(json.loads(device['readings_json'])['moisture'], 50)
        self.assertEqual(len(json.loads(device['history_json'])), 2)
        self.assertNotEqual(device['last_seen'], 'before')

    def test_non_active_statuses_are_rejected_without_writes(self):
        for status in ('Offline', 'Inactive', 'Maintenance'):
            with self.subTest(status=status):
                self.keepalive.execute('UPDATE devices SET status = ? WHERE id = ?', (status, 'SM-TEST'))
                self.keepalive.commit()
                original = self.keepalive.execute(
                    'SELECT readings_json, history_json, last_seen FROM devices WHERE id = ?', ('SM-TEST',)
                ).fetchone()

                response = self.client.post('/api/readings', json=self._payload())

                self.assertEqual(response.status_code, 409)
                self.assertIn('only for Active devices', response.get_json()['error'])
                self.assertIn(status, response.get_json()['error'])
                self.assertEqual(self.keepalive.execute('SELECT COUNT(*) FROM sensor_readings').fetchone()[0], 0)
                self.assertEqual(self.keepalive.execute('SELECT COUNT(*) FROM alerts').fetchone()[0], 0)
                current = self.keepalive.execute(
                    'SELECT readings_json, history_json, last_seen FROM devices WHERE id = ?', ('SM-TEST',)
                ).fetchone()
                self.assertEqual(tuple(current), tuple(original))

    def test_legacy_request_is_unchanged_for_non_active_device(self):
        self.keepalive.execute("UPDATE devices SET status = 'Inactive' WHERE id = 'SM-TEST'")
        self.keepalive.commit()
        response = self.client.post('/api/readings', json={
            'sensor': 'soil_moisture', 'field': 'A', 'value': 50, 'source': 'manual'
        })
        self.assertEqual(response.status_code, 201)
        row = self.keepalive.execute('SELECT device_id, metric_key FROM sensor_readings').fetchone()
        self.assertEqual(tuple(row), (None, None))


if __name__ == '__main__':
    unittest.main()
