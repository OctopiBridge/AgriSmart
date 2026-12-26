"""Sensor reading routes and threshold event processing, registered from app.py."""
from contextlib import closing

from flask import Blueprint, jsonify, request

from db import get_db_connection
from operations import apply_pump_action
from thresholds_alerts import get_effective_thresholds

readings_bp = Blueprint('readings', __name__)

# Allowed range for each sensor
LIMITS = {'soil_moisture': (0, 100), 'soil_nitrogen': (0, 500), 'soil_phosphorus': (0, 500),
          'soil_potassium': (0, 500), 'soil_ph': (0, 14), 'air_temperature': (-10, 60),
          'light': (0, 150000), 'motion': (0, 1)}


def _process_reading_events(conn, sensor, field, value):
    """Evaluate a reading against configured thresholds, log alerts, and trigger auto-operations."""
    cfg = get_effective_thresholds(conn, field)
    created_alerts = []

    def record_alert(category, severity, message, threshold_val):
        cursor = conn.execute(
            '''INSERT INTO alerts (sensor_type, field_name, category, severity, message, value, threshold_value)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (sensor, field, category, severity, message, value, threshold_val),
        )
        created_alerts.append(cursor.lastrowid)

    if sensor == 'soil_moisture':
        if value <= cfg['soilCritical']:
            record_alert('Moisture', 'critical', f'Field {field} soil moisture critical ({value}%)', cfg['soilCritical'])
            apply_pump_action(
                conn, field, action='start', mode='auto',
                performed_by='Auto-Irrigation',
                notes=f'Auto-started: soil moisture {value}% <= {cfg["soilCritical"]}%',
            )
        elif value <= cfg['soilLow']:
            record_alert('Moisture', 'warning', f'Field {field} soil moisture low ({value}%)', cfg['soilLow'])
        elif value > cfg['soilHigh']:
            record_alert('Moisture', 'warning', f'Field {field} soil moisture high ({value}%)', cfg['soilHigh'])
            apply_pump_action(
                conn, field, action='stop', mode='auto',
                performed_by='Auto-Irrigation',
                notes=f'Auto-stopped: soil moisture {value}% > {cfg["soilHigh"]}%',
            )
    elif sensor == 'air_temperature':
        if value < cfg['tempLow']:
            record_alert('Temperature', 'warning', f'Field {field} air temperature low ({value} °C)', cfg['tempLow'])
        elif value > cfg['tempHigh']:
            record_alert('Temperature', 'critical', f'Field {field} air temperature high ({value} °C)', cfg['tempHigh'])
    elif sensor == 'soil_nitrogen':
        if value < cfg['nMin']:
            record_alert('Nutrient', 'warning', f'Field {field} nitrogen low ({value} mg/kg)', cfg['nMin'])
        elif value > cfg['nMax']:
            record_alert('Nutrient', 'warning', f'Field {field} nitrogen high ({value} mg/kg)', cfg['nMax'])
    elif sensor == 'soil_phosphorus':
        if value < cfg['pMin']:
            record_alert('Nutrient', 'warning', f'Field {field} phosphorus low ({value} mg/kg)', cfg['pMin'])
        elif value > cfg['pMax']:
            record_alert('Nutrient', 'warning', f'Field {field} phosphorus high ({value} mg/kg)', cfg['pMax'])
    elif sensor == 'soil_potassium':
        if value < cfg['kMin']:
            record_alert('Nutrient', 'warning', f'Field {field} potassium low ({value} mg/kg)', cfg['kMin'])
        elif value > cfg['kMax']:
            record_alert('Nutrient', 'warning', f'Field {field} potassium high ({value} mg/kg)', cfg['kMax'])
    elif sensor == 'soil_ph':
        if value < cfg['phMin'] or value > cfg['phMax']:
            bound = cfg['phMin'] if value < cfg['phMin'] else cfg['phMax']
            record_alert('Nutrient', 'warning', f'Field {field} soil pH out of range ({value})', bound)
    elif sensor == 'motion' and value >= 1:
        record_alert('Motion', 'warning', f'Field {field} motion detected', 1)

    return created_alerts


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
    with closing(get_db_connection()) as conn, conn:
        conn.execute('INSERT INTO sensor_readings (sensor_type, field_name, value, source) '
                     'VALUES (?, ?, ?, ?)', (sensor, field, value, source))
        alert_ids = _process_reading_events(conn, sensor, field, value)
    return jsonify({'success': True, 'alertsCreated': len(alert_ids)}), 201


@readings_bp.route('/api/readings', methods=['GET'])
def list_readings():
    with closing(get_db_connection()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, value, source, created_at, "
            "strftime('%s','now') - strftime('%s', created_at) AS age "
            "FROM sensor_readings ORDER BY id DESC LIMIT 24").fetchall()
    return jsonify([dict(r) for r in rows])


@readings_bp.route('/api/readings/history')
def history():
    minutes = min(max(request.args.get('minutes', 15, type=int), 1), 10080)
    size = minutes * 2  # seconds per point, giving about 30 points
    with closing(get_db_connection()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, CAST(strftime('%s', created_at) AS INTEGER) / ? AS t, "
            "AVG(value) AS avg, MAX(value) AS max, SUM(value) AS total "
            "FROM sensor_readings WHERE created_at >= datetime('now', ?) "
            "GROUP BY sensor_type, field_name, t ORDER BY t",
            (size, f'-{minutes} minutes')).fetchall()
    return jsonify([dict(r) for r in rows])
