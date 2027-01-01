"""Device types and devices management routes."""
import json
import re
from contextlib import closing
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from db import get_db_connection

devices_bp = Blueprint('devices', __name__)

VALID_STATUSES = {'Active', 'Inactive', 'Offline', 'Maintenance'}


def _slugify(text):
    return re.sub(r'[^a-z0-9]+', '-', str(text).lower()).strip('-')


def _row_to_type(row):
    return {
        'id': row['id'],
        'name': row['name'],
        'defaultUnit': row['default_unit'],
        'active': bool(row['active']),
        'fields': json.loads(row['fields_json']),
        'readings': json.loads(row['readings_json']),
    }


def _row_to_device(row):
    return {
        'id': row['id'],
        'name': row['name'],
        'typeId': row['type_id'],
        'field': row['field'],
        'status': row['status'],
        'readings': json.loads(row['readings_json']),
        'history': json.loads(row['history_json']),
        'lastSeen': row['last_seen'],
    }


def _is_json_compatible_history(history):
    if not isinstance(history, list):
        return False
    try:
        json.dumps(history, allow_nan=False)
    except (TypeError, ValueError, OverflowError):
        return False
    return True


def _normalize_device_readings(type_id, readings):
    """Allow a new soil-moisture device to be registered before its first reading."""
    if type_id == 'soil-moisture' and readings is None:
        return {}
    if not isinstance(readings, dict):
        return None
    normalized = dict(readings)
    if type_id == 'soil-moisture' and normalized.get('moisture') in (None, ''):
        normalized.pop('moisture', None)
    return normalized


def _validate_readings_config(readings):
    if not isinstance(readings, list) or not readings:
        return False
    seen_keys = set()
    for metric in readings:
        if not isinstance(metric, dict):
            return False
        key = str(metric.get('key', '')).strip()
        label = str(metric.get('label', '')).strip()
        unit = str(metric.get('unit', '')).strip()
        precision = metric.get('precision')
        dmin = metric.get('displayMin')
        dmax = metric.get('displayMax')
        if not key or not re.match(r'^[a-zA-Z][a-zA-Z0-9_-]*$', key):
            return False
        if key.lower() in seen_keys or not label or not unit:
            return False
        seen_keys.add(key.lower())
        if not isinstance(precision, int) or isinstance(precision, bool) or not 0 <= precision <= 4:
            return False
        if (dmin is None) != (dmax is None):
            return False
        if dmin is not None:
            try:
                if float(dmin) >= float(dmax):
                    return False
            except (TypeError, ValueError):
                return False
    return True


def _migrate_readings_dict(source, renames):
    original = dict(source or {})
    updated = dict(original)
    for old_key, _ in renames:
        updated.pop(old_key, None)
    for old_key, new_key in renames:
        if old_key in original:
            updated[new_key] = original[old_key]
    return updated


@devices_bp.route('/api/device-types', methods=['GET'])
def list_device_types():
    with closing(get_db_connection()) as conn:
        rows = conn.execute('SELECT * FROM device_types ORDER BY rowid ASC').fetchall()
    return jsonify([_row_to_type(r) for r in rows])


@devices_bp.route('/api/device-types', methods=['POST'])
def create_device_type():
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).strip()
    default_unit = str(data.get('defaultUnit', '')).strip()
    fields = [str(f).strip() for f in (data.get('fields') or []) if str(f).strip()]
    fields = list(dict.fromkeys(fields))
    readings = data.get('readings')

    if not name or not default_unit or not fields or not _validate_readings_config(readings):
        return jsonify({'error': 'Invalid device type configuration'}), 400

    type_id = _slugify(name) or f"device-type-{int(datetime.now(timezone.utc).timestamp())}"
    cleaned_readings = [
        {
            'key': str(m['key']).strip(),
            'label': str(m['label']).strip(),
            'unit': str(m['unit']).strip(),
            'precision': m['precision'],
            'displayMin': m.get('displayMin'),
            'displayMax': m.get('displayMax'),
        }
        for m in readings
    ]

    with closing(get_db_connection()) as conn, conn:
        dup = conn.execute(
            'SELECT id FROM device_types WHERE LOWER(name) = LOWER(?) OR id = ?',
            (name, type_id),
        ).fetchone()
        if dup:
            return jsonify({'error': 'A device type with this name already exists'}), 409

        conn.execute(
            '''INSERT INTO device_types (id, name, default_unit, active, fields_json, readings_json)
               VALUES (?, ?, ?, 1, ?, ?)''',
            (type_id, name, default_unit, json.dumps(fields), json.dumps(cleaned_readings)),
        )
        row = conn.execute('SELECT * FROM device_types WHERE id = ?', (type_id,)).fetchone()
    return jsonify(_row_to_type(row)), 201


@devices_bp.route('/api/device-types/<type_id>', methods=['PUT'])
def update_device_type(type_id):
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).strip()
    default_unit = str(data.get('defaultUnit', '')).strip()
    fields = [str(f).strip() for f in (data.get('fields') or []) if str(f).strip()]
    fields = list(dict.fromkeys(fields))
    readings = data.get('readings')

    if not name or not default_unit or not fields or not _validate_readings_config(readings):
        return jsonify({'error': 'Invalid device type configuration'}), 400

    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT * FROM device_types WHERE id = ?', (type_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Device type not found'}), 404

        dup = conn.execute(
            'SELECT id FROM device_types WHERE id != ? AND LOWER(name) = LOWER(?)',
            (type_id, name),
        ).fetchone()
        if dup:
            return jsonify({'error': 'A device type with this name already exists'}), 409

        old_readings = json.loads(existing['readings_json'])
        old_keys = {m['key'] for m in old_readings}
        renames = []
        cleaned_readings = []
        for m in readings:
            orig_key = str(m.get('originalKey') or '').strip()
            new_key = str(m['key']).strip()
            if new_key in old_keys and orig_key != new_key:
                return jsonify({'error': f'Metric key "{new_key}" is already used by another reading'}), 409
            if orig_key and orig_key != new_key:
                renames.append((orig_key, new_key))
            cleaned_readings.append({
                'key': new_key,
                'label': str(m['label']).strip(),
                'unit': str(m['unit']).strip(),
                'precision': m['precision'],
                'displayMin': m.get('displayMin'),
                'displayMax': m.get('displayMax'),
            })

        conn.execute(
            '''UPDATE device_types
               SET name = ?, default_unit = ?, fields_json = ?, readings_json = ?, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?''',
            (name, default_unit, json.dumps(fields), json.dumps(cleaned_readings), type_id),
        )

        if renames:
            dev_rows = conn.execute('SELECT id, readings_json, history_json FROM devices WHERE type_id = ?', (type_id,)).fetchall()
            for dev in dev_rows:
                new_r = _migrate_readings_dict(json.loads(dev['readings_json']), renames)
                hist = json.loads(dev['history_json'])
                for entry in hist:
                    entry['readings'] = _migrate_readings_dict(entry.get('readings'), renames)
                conn.execute(
                    'UPDATE devices SET readings_json = ?, history_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                    (json.dumps(new_r), json.dumps(hist), dev['id']),
                )

        updated = conn.execute('SELECT * FROM device_types WHERE id = ?', (type_id,)).fetchone()
    return jsonify(_row_to_type(updated))


@devices_bp.route('/api/device-types/<type_id>/status', methods=['PATCH'])
def toggle_device_type_status(type_id):
    data = request.get_json(silent=True) or {}
    if 'active' not in data:
        return jsonify({'error': 'active field is required'}), 400
    active = 1 if bool(data['active']) else 0

    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT id FROM device_types WHERE id = ?', (type_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Device type not found'}), 404
        conn.execute(
            'UPDATE device_types SET active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            (active, type_id),
        )
        updated = conn.execute('SELECT * FROM device_types WHERE id = ?', (type_id,)).fetchone()
    return jsonify(_row_to_type(updated))


@devices_bp.route('/api/device-types/<type_id>', methods=['DELETE'])
def delete_device_type(type_id):
    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT id FROM device_types WHERE id = ?', (type_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Device type not found'}), 404
        in_use = conn.execute('SELECT 1 FROM devices WHERE type_id = ? LIMIT 1', (type_id,)).fetchone()
        if in_use:
            return jsonify({'error': 'This type is in use. Edit or deactivate it instead.'}), 409
        conn.execute('DELETE FROM device_types WHERE id = ?', (type_id,))
    return jsonify({'success': True})


@devices_bp.route('/api/devices', methods=['GET'])
def list_devices():
    with closing(get_db_connection()) as conn:
        rows = conn.execute('SELECT * FROM devices ORDER BY id ASC').fetchall()
    return jsonify([_row_to_device(r) for r in rows])


@devices_bp.route('/api/devices', methods=['POST'])
def create_device():
    data = request.get_json(silent=True) or {}
    device_id = str(data.get('id', '')).strip()
    name = str(data.get('name', '')).strip()
    type_id = str(data.get('typeId', '')).strip()
    field = str(data.get('field', '')).strip()
    status = str(data.get('status', 'Active')).strip()
    readings = _normalize_device_readings(type_id, data.get('readings'))

    if not device_id or not name or not type_id or not field or status not in VALID_STATUSES:
        return jsonify({'error': 'Missing or invalid device fields'}), 400
    if readings is None:
        return jsonify({'error': 'readings must be an object'}), 400
    if 'history' in data and not _is_json_compatible_history(data['history']):
        return jsonify({'error': 'history must be a JSON-compatible list'}), 400

    now_iso = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    history = data['history'] if 'history' in data else [{'timestamp': now_iso, 'readings': readings}]
    last_seen = data.get('lastSeen') or now_iso

    with closing(get_db_connection()) as conn, conn:
        if not conn.execute('SELECT 1 FROM device_types WHERE id = ?', (type_id,)).fetchone():
            return jsonify({'error': 'Invalid device type'}), 400
        if conn.execute('SELECT 1 FROM devices WHERE LOWER(id) = LOWER(?)', (device_id,)).fetchone():
            return jsonify({'error': 'Device ID must be unique'}), 409
        conn.execute(
            '''INSERT INTO devices (id, name, type_id, field, status, readings_json, history_json, last_seen)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
            (device_id, name, type_id, field, status, json.dumps(readings), json.dumps(history), last_seen),
        )
        row = conn.execute('SELECT * FROM devices WHERE id = ?', (device_id,)).fetchone()
    return jsonify(_row_to_device(row)), 201


@devices_bp.route('/api/devices/<device_id>', methods=['PUT'])
def update_device(device_id):
    data = request.get_json(silent=True) or {}
    new_id = str(data.get('id') or device_id).strip()
    name = str(data.get('name', '')).strip()
    type_id = str(data.get('typeId', '')).strip()
    field = str(data.get('field', '')).strip()
    status = str(data.get('status', 'Active')).strip()
    readings = _normalize_device_readings(type_id, data.get('readings'))

    if not new_id or not name or not type_id or not field or status not in VALID_STATUSES:
        return jsonify({'error': 'Missing or invalid device fields'}), 400
    if readings is None:
        return jsonify({'error': 'readings must be an object'}), 400
    if 'history' in data and not _is_json_compatible_history(data['history']):
        return jsonify({'error': 'history must be a JSON-compatible list'}), 400

    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT * FROM devices WHERE id = ?', (device_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Device not found'}), 404
        if not conn.execute('SELECT 1 FROM device_types WHERE id = ?', (type_id,)).fetchone():
            return jsonify({'error': 'Invalid device type'}), 400
        if new_id.lower() != device_id.lower():
            if conn.execute('SELECT 1 FROM devices WHERE LOWER(id) = LOWER(?)', (new_id,)).fetchone():
                return jsonify({'error': 'Device ID must be unique'}), 409

        last_seen = data.get('lastSeen') or existing['last_seen']
        history_json = json.dumps(data['history'], allow_nan=False) if 'history' in data else existing['history_json']
        conn.execute(
            '''UPDATE devices
               SET id = ?, name = ?, type_id = ?, field = ?, status = ?, readings_json = ?, history_json = ?, last_seen = ?, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?''',
            (new_id, name, type_id, field, status, json.dumps(readings), history_json, last_seen, device_id),
        )
        row = conn.execute('SELECT * FROM devices WHERE id = ?', (new_id,)).fetchone()
    return jsonify(_row_to_device(row))


@devices_bp.route('/api/devices/<device_id>/deactivate', methods=['PATCH'])
def deactivate_device(device_id):
    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT * FROM devices WHERE id = ?', (device_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Device not found'}), 404
        conn.execute(
            "UPDATE devices SET status = 'Inactive', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (device_id,),
        )
        row = conn.execute('SELECT * FROM devices WHERE id = ?', (device_id,)).fetchone()
    return jsonify(_row_to_device(row))
