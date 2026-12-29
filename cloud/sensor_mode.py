"""Manual mode: ignore edge readings. Automatic mode: accept them."""
import json
from contextlib import closing
from flask import Blueprint, jsonify, request
from db import get_db_connection

sensor_mode_bp = Blueprint('sensor_mode', __name__)


def get_mode():
    with closing(get_db_connection()) as conn:
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'sensorMode'").fetchone()
    return json.loads(row['value_json']) if row else 'manual'


@sensor_mode_bp.route('/api/sensor-mode', methods=['GET', 'PUT'])
def sensor_mode():
    if request.method == 'PUT':
        mode = (request.get_json(silent=True) or {}).get('mode')
        if mode not in ('manual', 'auto'):
            return jsonify({'error': 'mode must be manual or auto'}), 400
        with closing(get_db_connection()) as conn, conn:
            conn.execute("INSERT OR REPLACE INTO app_settings (key, value_json) "
                         "VALUES ('sensorMode', ?)", (json.dumps(mode),))
    return jsonify({'mode': get_mode()})


@sensor_mode_bp.before_app_request
def filter_edge_readings():
    if request.method == 'POST' and request.path == '/api/readings':
        data = request.get_json(silent=True) or {}
        from_edge = data.get('origin') == 'edge'  # the web page always sends a device
        if from_edge and get_mode() == 'manual':
            return jsonify({'success': True, 'ignored': 'manual mode'}), 200


@sensor_mode_bp.route('/api/irrigation-mode', methods=['GET', 'PUT'])
def irrigation_mode():
    import requests
    with closing(get_db_connection()) as conn, conn:
        if request.method == 'PUT':
            mode = (request.get_json(silent=True) or {}).get('mode')
            if mode not in ('MANUAL', 'AUTO'):
                return jsonify({'error': 'mode must be MANUAL or AUTO'}), 400
            conn.execute("INSERT OR REPLACE INTO app_settings (key, value_json) "
                         "VALUES ('irrigationMode', ?)", (json.dumps(mode),))
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'irrigationMode'").fetchone()
    mode = json.loads(row['value_json']) if row else 'MANUAL'
    if request.method == 'PUT':
        for field in 'ABCDEFGHIJ':
            try:
                requests.put('http://127.0.0.1:5000/control', json={'field': field, 'command': mode}, timeout=3)
            except requests.RequestException as error:
                print('Fog not reached:', error)
    return jsonify({'mode': mode})


@sensor_mode_bp.route('/api/security-mode', methods=['GET', 'PUT'])
def security_mode():
    with closing(get_db_connection()) as conn, conn:
        if request.method == 'PUT':
            mode = (request.get_json(silent=True) or {}).get('mode')
            if mode not in ('MANUAL', 'AUTO'):
                return jsonify({'error': 'mode must be MANUAL or AUTO'}), 400
            conn.execute("INSERT OR REPLACE INTO app_settings (key, value_json) "
                         "VALUES ('securityMode', ?)", (json.dumps(mode),))
        row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'securityMode'").fetchone()
    return jsonify({'mode': json.loads(row['value_json']) if row else 'MANUAL'})
