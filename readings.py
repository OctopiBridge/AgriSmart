"""Sensor reading routes, registered from app.py."""
import os
import sqlite3
from contextlib import closing

from flask import Blueprint, jsonify, request

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'database', 'app.db')
readings_bp = Blueprint('readings', __name__)

# Allowed range for each sensor
LIMITS = {'soil_moisture': (0, 100), 'soil_nitrogen': (0, 500), 'soil_phosphorus': (0, 500),
          'soil_potassium': (0, 500), 'soil_ph': (0, 14), 'air_temperature': (-10, 60),
          'light': (0, 150000), 'motion': (0, 1)}


def connect():
    os.makedirs(os.path.dirname(DATABASE), exist_ok=True)
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute('''CREATE TABLE IF NOT EXISTS sensor_readings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sensor_type TEXT NOT NULL, field_name TEXT NOT NULL,
        value REAL NOT NULL, source TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)''')
    return conn


@readings_bp.route('/api/readings', methods=['POST'])
def add_reading():
    data = request.get_json(silent=True) or {}
    try:
        value = float(data.get('value'))
    except (TypeError, ValueError):
        return jsonify({'error': 'value must be a number'}), 400
    field, source = data.get('field'), data.get('source')
    sensor = data.get('sensor')
    low, high = LIMITS.get(str(sensor), (1, 0))
    if (not low <= value <= high
            or field not in ('A', 'B', 'C', 'D') or source not in ('manual', 'simulation')):
        return jsonify({'error': 'invalid reading'}), 400
    with closing(connect()) as conn, conn:
        conn.execute('INSERT INTO sensor_readings (sensor_type, field_name, value, source) '
                     'VALUES (?, ?, ?, ?)', (sensor, field, value, source))
    return jsonify({'success': True}), 201


@readings_bp.route('/api/readings', methods=['GET'])
def list_readings():
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, value, source, created_at, "
            "strftime('%s','now') - strftime('%s', created_at) AS age "
            "FROM sensor_readings ORDER BY id DESC LIMIT 24").fetchall()
    return jsonify([dict(r) for r in rows])


@readings_bp.route('/api/readings/history')
def history():
    minutes = min(max(request.args.get('minutes', 15, type=int), 1), 10080)
    size = minutes * 2  # seconds per point, giving about 30 points
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, CAST(strftime('%s', created_at) AS INTEGER) / ? AS t, "
            "AVG(value) AS avg, MAX(value) AS max, SUM(value) AS total "
            "FROM sensor_readings WHERE created_at >= datetime('now', ?) "
            "GROUP BY sensor_type, field_name, t ORDER BY t",
            (size, f'-{minutes} minutes')).fetchall()
    return jsonify([dict(r) for r in rows])