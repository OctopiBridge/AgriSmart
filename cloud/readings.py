"""Sensor reading routes and threshold event processing, registered from app.py."""
import json
from contextlib import closing
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from cloud.db import get_db_connection
from cloud.operations import apply_pump_action
from cloud.thresholds_alerts import get_effective_thresholds

readings_bp = Blueprint('readings', __name__)

# Allowed range for each sensor
LIMITS = {'soil_moisture': (0, 100), 'soil_nitrogen': (0, 500), 'soil_phosphorus': (0, 500),
          'soil_potassium': (0, 500), 'soil_ph': (0, 14), 'air_temperature': (-10, 60),
          'light': (0, 150000), 'motion': (0, 1)}

METRIC_TO_SENSOR = {
    'moisture': 'soil_moisture',
    'soil_moisture': 'soil_moisture',
    'nitrogen': 'soil_nitrogen',
    'soil_nitrogen': 'soil_nitrogen',
    'phosphorus': 'soil_phosphorus',
    'soil_phosphorus': 'soil_phosphorus',
    'potassium': 'soil_potassium',
    'soil_potassium': 'soil_potassium',
    'ph': 'soil_ph',
    'soil_ph': 'soil_ph',
    'temperature': 'air_temperature',
    'air_temperature': 'air_temperature',
    'illuminance': 'light',
    'light': 'light',
    'motionCount': 'motion',
    'motion': 'motion',
}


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

    source = data.get('source')
    if source not in ('manual', 'simulation'):
        return jsonify({'error': 'invalid source'}), 400

    device_id = data.get('device_id')
    metric_key = data.get('metric_key')

    with closing(get_db_connection()) as conn, conn:
        if device_id and metric_key:
            dev = conn.execute('SELECT * FROM devices WHERE id = ?', (str(device_id).strip(),)).fetchone()
            if not dev:
                return jsonify({'error': 'device not found'}), 404
            sensor = METRIC_TO_SENSOR.get(str(metric_key).strip(), str(metric_key).strip())
            field = dev['field']
            if sensor in LIMITS:
                low, high = LIMITS[sensor]
                if not low <= value <= high:
                    return jsonify({'error': f'value out of range ({low} to {high})'}), 400

            now_iso = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
            readings_dict = json.loads(dev['readings_json'])
            readings_dict[str(metric_key).strip()] = value
            history_list = json.loads(dev['history_json'])
            history_list.append({'timestamp': now_iso, 'readings': dict(readings_dict)})
            history_list = history_list[-24:]
            conn.execute(
                '''UPDATE devices
                   SET readings_json = ?, history_json = ?, last_seen = ?, updated_at = CURRENT_TIMESTAMP
                   WHERE id = ?''',
                (json.dumps(readings_dict), json.dumps(history_list), now_iso, dev['id']),
            )
        else:
            field = data.get('field')
            sensor = data.get('sensor')
            low, high = LIMITS.get(str(sensor), (1, 0))
            valid_fields = {'A', 'B', 'C', 'D'} | {
                r['name'] for r in conn.execute('SELECT name FROM fields').fetchall()
            }
            if not low <= value <= high or field not in valid_fields:
                return jsonify({'error': 'invalid reading'}), 400

        conn.execute(
            'INSERT INTO sensor_readings (sensor_type, field_name, value, source) VALUES (?, ?, ?, ?)',
            (sensor, field, value, source),
        )
        alert_ids = _process_reading_events(conn, sensor, field, value)
    return jsonify({'success': True, 'alertsCreated': len(alert_ids)}), 201


@readings_bp.route('/api/readings', methods=['GET'])
def list_readings():
    limit = min(max(request.args.get('limit', 200, type=int), 1), 1000)
    with closing(get_db_connection()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, value, source, created_at, "
            "strftime('%s','now') - strftime('%s', created_at) AS age "
            "FROM sensor_readings ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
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
