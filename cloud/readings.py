"""Sensor reading routes and threshold event processing, registered from app.py."""
import json
from contextlib import closing
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from db import get_db_connection
from operations import apply_pump_action
from thresholds_alerts import get_effective_thresholds

# Irrigation decisions are made in the fog
apply_pump_action = lambda *a, **k: None

readings_bp = Blueprint('readings', __name__)

# Allowed range for each sensor
LIMITS = {'soil_moisture': (0, 100), 'soil_nitrogen': (0, 500), 'soil_phosphorus': (0, 500),
          'soil_potassium': (0, 500), 'soil_ph': (0, 14), 'air_temperature': (-10, 60),
          'light': (0, 150000), 'motion': (0, 1)}

DEVICE_SENSOR_MAP = {
    ('soil-moisture', 'moisture'): 'soil_moisture',
    ('air-temperature', 'temperature'): 'air_temperature',
    ('light', 'illuminance'): 'light',
    ('motion', 'motionCount'): 'motion',
    ('soil-nutrient', 'nitrogen'): 'soil_nitrogen',
    ('soil-nutrient', 'phosphorus'): 'soil_phosphorus',
    ('soil-nutrient', 'potassium'): 'soil_potassium',
    ('soil-nutrient', 'ph'): 'soil_ph',
}


def _process_reading_events(conn, sensor, field, value, device_id=None, reading_id=None):
    """Evaluate a reading against configured thresholds, log alerts, and trigger auto-operations."""
    cfg = get_effective_thresholds(conn, field, device_id)
    created_alerts = []

    def record_alert(category, severity, message, threshold_val, alert_value=None):
        # One open alert per problem: skip if it has not been resolved yet
        if conn.execute("SELECT 1 FROM alerts WHERE sensor_type = ? AND field_name = ? AND severity = ? "
                        "AND status != 'resolved'", (sensor, field, severity)).fetchone():
            return
        cursor = conn.execute(
            '''INSERT INTO alerts (sensor_type, field_name, category, severity, message, value, threshold_value)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (sensor, field, category, severity, message,
             value if alert_value is None else alert_value, threshold_val),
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
        window = int(cfg['motionWindow'])
        scope_clause = 'device_id = ?' if device_id else 'device_id IS NULL AND field_name = ?'
        scope_value = str(device_id) if device_id else field
        reading_filter = (
            f"sensor_type = 'motion' AND {scope_clause} AND value >= 1 "
            "AND created_at >= datetime('now', ?) AND created_at <= datetime('now')"
        )
        if reading_id is None:
            latest = conn.execute(
                f'SELECT MAX(id) FROM sensor_readings WHERE {reading_filter}',
                (scope_value, f'-{window} minutes'),
            ).fetchone()[0]
            reading_id = latest
        if reading_id is None:
            return created_alerts

        if device_id:
            scope_params = [scope_value, f'-{window} minutes']
        else:
            scope_params = [scope_value, f'-{window} minutes']
        current_count = conn.execute(
            f'SELECT COUNT(*) FROM sensor_readings WHERE {reading_filter} AND id <= ?',
            (*scope_params, reading_id),
        ).fetchone()[0]
        previous_count = conn.execute(
            f'SELECT COUNT(*) FROM sensor_readings WHERE {reading_filter} AND id < ?',
            (*scope_params, reading_id),
        ).fetchone()[0]
        required_count = int(cfg['motionCount'])
        if previous_count < required_count <= current_count:
            record_alert(
                'Motion', 'warning',
                f'Field {field} recorded {current_count} motions within {window} minutes',
                required_count, alert_value=current_count,
            )
    elif sensor == 'light':
        try:
            start = datetime.strptime(cfg['nightStart'], '%H:%M').time()
            end = datetime.strptime(cfg['nightEnd'], '%H:%M').time()
            now = datetime.now().time()
            is_night = start <= now < end if start < end else now >= start or now < end
        except (TypeError, ValueError):
            is_night = False
        threshold = cfg['lightNightLux'] if is_night else cfg['lightDayLux']
        if value < threshold:
            period = 'night' if is_night else 'day'
            record_alert(
                'Light', 'warning',
                f'Field {field} light level is below the {period} threshold ({value} lux)',
                threshold,
            )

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
    device_id = data.get('device_id')
    metric_key = data.get('metric_key')

    if (device_id is None) != (metric_key is None):
        return jsonify({'error': 'device_id and metric_key must be provided together'}), 400

    with closing(get_db_connection()) as conn, conn:
        device = None
        if device_id is not None:
            device_id = str(device_id).strip()
            metric_key = str(metric_key).strip()
            if not device_id or not metric_key:
                return jsonify({'error': 'device_id and metric_key are required for device-linked readings'}), 400
            device = conn.execute(
                '''SELECT d.id, d.type_id, d.field, d.status, dt.id AS registered_type_id,
                          dt.fields_json, dt.readings_json, d.readings_json AS current_readings_json,
                          d.history_json
                   FROM devices AS d
                   LEFT JOIN device_types AS dt ON dt.id = d.type_id
                   WHERE d.id = ?''',
                (device_id,),
            ).fetchone()
            if not device:
                return jsonify({'error': 'Registered device not found'}), 404
            if device['status'] != 'Active':
                return jsonify({
                    'error': f'Readings are accepted only for Active devices (current status: {device["status"]}).'
                }), 409
            if not device['registered_type_id']:
                return jsonify({'error': 'The registered device type could not be found'}), 409

            try:
                supported_fields = json.loads(device['fields_json'])
                metrics = json.loads(device['readings_json'])
            except (TypeError, json.JSONDecodeError):
                return jsonify({'error': 'The registered device type configuration is invalid'}), 500

            if not isinstance(supported_fields, list) or not isinstance(metrics, list):
                return jsonify({'error': 'The registered device type configuration is invalid'}), 500
            if not conn.execute('SELECT 1 FROM fields WHERE name = ?', (device['field'],)).fetchone():
                return jsonify({'error': 'The device is assigned to a field that is not registered'}), 409
            if device['field'] not in supported_fields:
                return jsonify({'error': 'The device type does not support the device assigned field'}), 409
            if not any(isinstance(metric, dict) and metric.get('key') == metric_key for metric in metrics):
                return jsonify({'error': f'Metric "{metric_key}" is not supported by this device type'}), 400

            mapped_sensor = DEVICE_SENSOR_MAP.get((device['type_id'], metric_key))
            if not mapped_sensor:
                return jsonify({'error': 'This device type and metric do not have a supported threshold mapping'}), 400
            if sensor is not None and str(sensor) != mapped_sensor:
                return jsonify({'error': 'sensor conflicts with the registered device metric mapping'}), 400
            sensor = mapped_sensor
            # Device metadata is authoritative. Ignore a client-supplied field value.
            field = device['field']

        low, high = LIMITS.get(str(sensor), (1, 0))
        valid_field = (
            field in ('A', 'B', 'C', 'D') if device is None
            else isinstance(field, str) and bool(field.strip())
        )
        if (not low <= value <= high or not valid_field
                or source not in ('manual', 'simulation')):
            return jsonify({'error': 'invalid reading'}), 400

        current_readings = None
        history = None
        if device is not None:
            try:
                current_readings = json.loads(device['current_readings_json'])
                history = json.loads(device['history_json'])
            except (TypeError, json.JSONDecodeError):
                return jsonify({'error': 'The registered device reading history is invalid'}), 500
            if not isinstance(current_readings, dict) or not isinstance(history, list):
                return jsonify({'error': 'The registered device reading history is invalid'}), 500

        reading_cursor = conn.execute(
            '''INSERT INTO sensor_readings
               (sensor_type, field_name, value, source, device_id, metric_key)
               VALUES (?, ?, ?, ?, ?, ?)''',
            (sensor, field, value, source, device_id, metric_key),
        )
        if device is not None:
            current_readings[metric_key] = value
            history.append({
                'timestamp': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
                'readings': dict(current_readings),
            })
            last_seen = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
            conn.execute(
                '''UPDATE devices
                   SET readings_json = ?, history_json = ?, last_seen = ?,
                       updated_at = CURRENT_TIMESTAMP
                   WHERE id = ?''',
                (json.dumps(current_readings), json.dumps(history[-500:]), last_seen, device_id),
            )
        alert_ids = _process_reading_events(
            conn, sensor, field, value, device_id=device_id, reading_id=reading_cursor.lastrowid
        )
    return jsonify({'success': True, 'alertsCreated': len(alert_ids)}), 201


@readings_bp.route('/api/readings', methods=['GET'])
def list_readings():
    device_id = request.args.get('device_id', type=str)
    metric_key = request.args.get('metric_key', type=str)
    filters = []
    params = []
    if device_id:
        filters.append('device_id = ?')
        params.append(device_id)
    if metric_key:
        filters.append('metric_key = ?')
        params.append(metric_key)
    where = (' WHERE ' + ' AND '.join(filters)) if filters else ''
    attribution = ', device_id, metric_key' if filters else ''
    with closing(get_db_connection()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, value, source, created_at, "
            "strftime('%s','now') - strftime('%s', created_at) AS age" + attribution +
            ' FROM sensor_readings' + where + ' ORDER BY id DESC LIMIT 24',
            params,
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@readings_bp.route('/api/readings/history')
def history():
    minutes = min(max(request.args.get('minutes', 15, type=int), 1), 10080)
    size = minutes * 2  # seconds per point, giving about 30 points
    device_id = request.args.get('device_id', type=str)
    metric_key = request.args.get('metric_key', type=str)
    filters = ["created_at >= datetime('now', ?)"]
    params = [size, f'-{minutes} minutes']
    if device_id:
        filters.append('device_id = ?')
        params.append(device_id)
    if metric_key:
        filters.append('metric_key = ?')
        params.append(metric_key)
    attribution = ', device_id, metric_key' if device_id or metric_key else ''
    grouping = ', device_id, metric_key' if device_id or metric_key else ''
    with closing(get_db_connection()) as conn:
        rows = conn.execute(
            "SELECT sensor_type, field_name, CAST(strftime('%s', created_at) AS INTEGER) / ? AS t, "
            "AVG(value) AS avg, MAX(value) AS max, SUM(value) AS total" + attribution +
            ' FROM sensor_readings WHERE ' + ' AND '.join(filters) +
            ' GROUP BY sensor_type, field_name, t' + grouping + ' ORDER BY t',
            params,
        ).fetchall()
    return jsonify([dict(r) for r in rows])
