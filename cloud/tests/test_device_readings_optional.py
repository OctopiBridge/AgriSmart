import json
import sqlite3
import unittest
from uuid import uuid4

from flask import Flask

import devices


class OptionalSoilMoistureDeviceReadingTests(unittest.TestCase):
    def setUp(self):
        self.uri = f'file:optional_device_readings_{uuid4().hex}?mode=memory&cache=shared'
        self.keepalive = sqlite3.connect(self.uri, uri=True)
        self.keepalive.row_factory = sqlite3.Row
        self.keepalive.executescript('''
            CREATE TABLE device_types (id TEXT PRIMARY KEY);
            CREATE TABLE devices (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, type_id TEXT NOT NULL,
                field TEXT NOT NULL, status TEXT NOT NULL, readings_json TEXT NOT NULL,
                history_json TEXT NOT NULL, last_seen TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO device_types (id) VALUES ('soil-moisture'), ('air-temperature');
        ''')
        self.keepalive.commit()
        self.original_connection = devices.get_db_connection
        devices.get_db_connection = self._connect_test_db
        app = Flask(__name__)
        app.register_blueprint(devices.devices_bp)
        self.client = app.test_client()

    def tearDown(self):
        devices.get_db_connection = self.original_connection
        self.keepalive.close()

    def _connect_test_db(self):
        conn = sqlite3.connect(self.uri, uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def _payload(self, device_id, type_id='soil-moisture', **overrides):
        payload = {
            'id': device_id,
            'name': f'Device {device_id}',
            'typeId': type_id,
            'field': 'North Field',
            'status': 'Active',
        }
        payload.update(overrides)
        return payload

    def test_soil_moisture_device_accepts_missing_readings(self):
        response = self.client.post('/api/devices', json=self._payload('SM-NEW'))
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()['readings'], {})

    def test_soil_moisture_device_omits_blank_moisture_value(self):
        response = self.client.post(
            '/api/devices', json=self._payload('SM-BLANK', readings={'moisture': ''})
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()['readings'], {})

    def test_other_device_type_still_requires_readings_object(self):
        response = self.client.post(
            '/api/devices', json=self._payload('AT-MISSING', 'air-temperature')
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()['error'], 'readings must be an object')

    def test_other_sensor_metric_is_preserved(self):
        response = self.client.post(
            '/api/devices',
            json=self._payload('AT-READING', 'air-temperature', readings={'temperature': 28.5}),
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()['readings'], {'temperature': 28.5})

    def test_required_device_fields_remain_required(self):
        response = self.client.post(
            '/api/devices', json=self._payload('SM-NONAME', name=' ', readings={})
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()['error'], 'Missing or invalid device fields')


if __name__ == '__main__':
    unittest.main()
