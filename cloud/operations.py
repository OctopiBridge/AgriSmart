"""Auto and manual farm operations routes and state management."""
import json
import time
from contextlib import closing
from datetime import datetime

from flask import Blueprint, jsonify, request

from db import DEFAULT_OPERATION_FIELDS, get_db_connection

operations_bp = Blueprint('operations', __name__)
CUTOFF = 20


def _now_hms():
    return datetime.now().strftime('%H:%M:%S')


def _sync_fields_with_db(conn, existing_fields):
    """Build the operations field list from the fields table while preserving startedAt."""
    running_map = {f['name']: f.get('startedAt') for f in existing_fields if isinstance(f, dict) and f.get('name')}
    db_rows = conn.execute('SELECT name, plants FROM fields ORDER BY id ASC').fetchall()
    if not db_rows:
        return existing_fields
    synced = []
    for r in db_rows:
        label = f"{r['name']} ({r['plants']})" if r['plants'] else r['name']
        started = running_map.get(label)
        if started is None:
            started = running_map.get(r['name'])
        synced.append({'name': label, 'startedAt': started})
    return synced


def _get_state_row(conn):
    row = conn.execute('SELECT * FROM operations_state WHERE id = 1').fetchone()
    if not row:
        conn.execute(
            "INSERT INTO operations_state (id, tank, light, alarm_status, fields_json) VALUES (1, 72, 0, 'Armed, idle', ?)",
            (json.dumps(DEFAULT_OPERATION_FIELDS),),
        )
        row = conn.execute('SELECT * FROM operations_state WHERE id = 1').fetchone()
    return row


def _build_operations_payload(conn):
    state_row = _get_state_row(conn)
    synced_fields = _sync_fields_with_db(conn, json.loads(state_row['fields_json']))
    history_rows = conn.execute(
        'SELECT * FROM operations_history ORDER BY id DESC LIMIT 100'
    ).fetchall()
    return {
        'tank': state_row['tank'],
        'light': bool(state_row['light']),
        'alarmStatus': state_row['alarm_status'],
        'fields': synced_fields,
        'history': [
            {
                'id': r['id'],
                'field': r['field_name'],
                'type': r['operation_type'],
                'mode': r['mode'],
                'start': r['start_time'],
                'end': r['end_time'],
                'duration': r['duration'],
                'by': r['performed_by'],
                'status': r['status'],
                'notes': r['notes'] or '',
            }
            for r in history_rows
        ],
    }


def _stop_field_pump(conn, field_obj, now_ms):
    running = conn.execute(
        "SELECT id FROM operations_history WHERE field_name = ? AND status = 'Running' ORDER BY id DESC LIMIT 1",
        (field_obj['name'],),
    ).fetchone()
    if running and field_obj.get('startedAt'):
        mins = max(1, round((now_ms - field_obj['startedAt']) / 60000))
        conn.execute(
            "UPDATE operations_history SET end_time = ?, duration = ?, status = 'Completed' WHERE id = ?",
            (_now_hms(), f'{mins} min', running['id']),
        )
    field_obj['startedAt'] = None


def apply_pump_action(conn, field_match, action='toggle', mode='manual', performed_by='Operator', notes=''):
    """Start, stop, or toggle a field's irrigation pump within an existing DB connection."""
    state_row = _get_state_row(conn)
    fields = _sync_fields_with_db(conn, json.loads(state_row['fields_json']))
    tank = state_row['tank']
    now_ms = int(time.time() * 1000)

    target = None
    for f in fields:
        if (f['name'] == field_match
                or f['name'].startswith(f'{field_match} (')
                or f['name'].startswith(f'Field {field_match} ')):
            target = f
            break
    if target is None and field_match in tuple('ABCDEFGHIJ') and fields:
        idx = ord(field_match) - ord('A')
        if 0 <= idx < len(fields):
            target = fields[idx]
    if target is None:
        return None, 'Unknown field'

    is_running = bool(target.get('startedAt'))
    if action == 'toggle':
        action = 'stop' if is_running else 'start'

    if action == 'stop':
        if is_running:
            _stop_field_pump(conn, target, now_ms)
    elif action == 'start':
        if tank < CUTOFF:
            return None, 'Tank is below 20%. Pumps cannot start until refilled.'
        if not is_running:
            target['startedAt'] = now_ms
            conn.execute(
                '''INSERT INTO operations_history
                   (field_name, operation_type, mode, start_time, end_time, duration, performed_by, status, notes)
                   VALUES (?, 'Drip irrigation', ?, ?, '–', 'Active', ?, 'Running', ?)''',
                (target['name'], mode, _now_hms(), performed_by, notes),
            )
    else:
        return None, 'Invalid pump action'

    conn.execute(
        'UPDATE operations_state SET fields_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
        (json.dumps(fields),),
    )
    return target, None


@operations_bp.route('/api/operations', methods=['GET'])
def get_operations():
    with closing(get_db_connection()) as conn, conn:
        return jsonify(_build_operations_payload(conn))


@operations_bp.route('/api/operations/pump', methods=['POST'])
def control_pump():
    data = request.get_json(silent=True) or {}
    field = str(data.get('field', '')).strip()
    action = str(data.get('action', 'toggle')).strip()
    mode = str(data.get('mode', 'manual')).strip()
    by = str(data.get('by', 'Operator')).strip() or 'Operator'
    notes = str(data.get('notes', '')).strip()

    with closing(get_db_connection()) as conn, conn:
        _, err = apply_pump_action(conn, field, action=action, mode=mode, performed_by=by, notes=notes)
        if err:
            return jsonify({'error': err}), 400
        return jsonify(_build_operations_payload(conn))


@operations_bp.route('/api/operations/tank', methods=['POST'])
def update_tank():
    data = request.get_json(silent=True) or {}
    with closing(get_db_connection()) as conn, conn:
        state_row = _get_state_row(conn)
        current_tank = state_row['tank']
        if 'tank' in data:
            try:
                next_tank = max(0, min(100, int(data['tank'])))
            except (TypeError, ValueError):
                return jsonify({'error': 'Invalid tank level'}), 400
        else:
            next_tank = 72 if current_tank < CUTOFF else 12

        fields = json.loads(state_row['fields_json'])
        if next_tank < CUTOFF:
            now_ms = int(time.time() * 1000)
            for f in fields:
                if f.get('startedAt'):
                    _stop_field_pump(conn, f, now_ms)

        conn.execute(
            'UPDATE operations_state SET tank = ?, fields_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
            (next_tank, json.dumps(fields)),
        )
        return jsonify(_build_operations_payload(conn))


@operations_bp.route('/api/operations/light', methods=['POST'])
def update_light():
    data = request.get_json(silent=True) or {}
    with closing(get_db_connection()) as conn, conn:
        state_row = _get_state_row(conn)
        next_light = int(bool(data['light'])) if 'light' in data else (0 if state_row['light'] else 1)
        conn.execute(
            'UPDATE operations_state SET light = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
            (next_light,),
        )
        return jsonify(_build_operations_payload(conn))


@operations_bp.route('/api/operations/alarm', methods=['POST'])
def update_alarm():
    data = request.get_json(silent=True) or {}
    status = str(data.get('status', 'Triggered')).strip()
    with closing(get_db_connection()) as conn, conn:
        _get_state_row(conn)
        conn.execute(
            'UPDATE operations_state SET alarm_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1',
            (status,),
        )
        return jsonify(_build_operations_payload(conn))


@operations_bp.route('/api/operations/history', methods=['POST'])
def add_operation_history():
    data = request.get_json(silent=True) or {}
    field = str(data.get('field', '')).strip()
    op_type = str(data.get('type', '')).strip()
    start_time = str(data.get('start', '')).strip() or _now_hms()
    by = str(data.get('by', 'Operator')).strip() or 'Operator'
    mode = str(data.get('mode', 'manual')).strip() or 'manual'
    notes = str(data.get('notes', '')).strip()

    if not field or not op_type:
        return jsonify({'error': 'field and type are required'}), 400

    with closing(get_db_connection()) as conn, conn:
        conn.execute(
            '''INSERT INTO operations_history
               (field_name, operation_type, mode, start_time, end_time, duration, performed_by, status, notes)
               VALUES (?, ?, ?, ?, '–', '–', ?, 'Completed', ?)''',
            (field, op_type, mode, start_time, by, notes),
        )
        return jsonify(_build_operations_payload(conn)), 201


# ---- Lab 2 link: pass pump changes on to the fog ----
import urllib.request

FOG_URL = 'http://127.0.0.1:5000/control'
_last_sent = {}


@operations_bp.after_app_request
def sync_pumps(response):
    if request.method != 'POST' or response.status_code >= 400:
        return response
    with closing(get_db_connection()) as conn, conn:
        saved = json.loads(_get_state_row(conn)['fields_json'])
        pumps = _sync_fields_with_db(conn, saved)
    # First four fields in order are A, B, C, D
    for letter, pump in zip('ABCDEFGHIJ', pumps):
        command = 'ON' if pump.get('startedAt') else 'OFF'
        if _last_sent.get(letter) == command:
            continue
        body = json.dumps({'field': letter, 'command': command}).encode()
        req = urllib.request.Request(
            FOG_URL, body, {'Content-Type': 'application/json'}, method='PUT')
        try:
            with urllib.request.urlopen(req, timeout=3):
                _last_sent[letter] = command
        except OSError as error:
            print('Fog not reached:', error)
    return response


_sent_security = {}


@operations_bp.after_app_request
def sync_security(response):
    """Pass floodlight and alarm changes to the fog."""
    if request.method != 'POST' or not request.path.startswith('/api/operations/') or response.status_code >= 400:
        return response
    with closing(get_db_connection()) as conn, conn:
        row = _get_state_row(conn)
        states = {'floodlight': bool(row['light']), 'alarm': row['alarm_status'] == 'Triggered'}
    for name, on in states.items():
        if _sent_security.get(name) == on:
            continue
        req = urllib.request.Request('http://127.0.0.1:5000/actuator', json.dumps({'name': name, 'on': on}).encode(),
                                     {'Content-Type': 'application/json'}, method='PUT')
        try:
            with urllib.request.urlopen(req, timeout=3):
                _sent_security[name] = on
        except OSError as error:
            print('Fog not reached:', error)
    return response


# ---- The tank is measured at the edge; the cloud only records it ----
@operations_bp.route('/api/operations/tank-level', methods=['POST'])
def tank_level():
    level = int((request.get_json(silent=True) or {}).get('tank', 0))
    with closing(get_db_connection()) as conn, conn:
        fields = json.loads(_get_state_row(conn)['fields_json'])
        if level < CUTOFF:
            for field in fields:
                if field.get('startedAt'):
                    _stop_field_pump(conn, field, int(time.time() * 1000))
        conn.execute('UPDATE operations_state SET tank = ?, fields_json = ? WHERE id = 1',
                     (level, json.dumps(fields)))
    return jsonify({'success': True})


@operations_bp.after_app_request
def sync_tank_button(response):
    """Tell the edge when the Simulate low tank / Refill button is pressed."""
    if request.method == 'POST' and request.path == '/api/operations/tank' and response.status_code < 400:
        with closing(get_db_connection()) as conn:
            low = conn.execute('SELECT tank FROM operations_state WHERE id = 1').fetchone()['tank'] < CUTOFF
        req = urllib.request.Request('http://127.0.0.1:5000/actuator', json.dumps({'name': 'tank', 'on': low}).encode(),
                                     {'Content-Type': 'application/json'}, method='PUT')
        try:
            urllib.request.urlopen(req, timeout=3).close()
        except OSError as error:
            print('Fog not reached:', error)
    return response
