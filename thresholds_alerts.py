"""Threshold configuration and alert management routes."""
import json
from contextlib import closing

from flask import Blueprint, jsonify, request

from db import DEFAULT_THRESHOLDS, SAMPLE_THRESHOLD_OVERRIDES, get_db_connection

thresholds_alerts_bp = Blueprint('thresholds_alerts', __name__)

VALID_ALERT_STATUSES = {'active', 'acknowledged', 'resolved'}
VALID_SEVERITIES = {'critical', 'warning', 'info'}


def get_effective_thresholds(conn, field_name=None, device_id=None):
    """Merge defaults, one field override, then this device's sensor override."""
    row = conn.execute(
        "SELECT config_json FROM thresholds WHERE scope_kind = 'defaults' AND scope_target = ''"
    ).fetchone()
    config = dict(DEFAULT_THRESHOLDS)
    if row:
        config.update(json.loads(row['config_json']))

    if field_name:
        field_key = str(field_name).lower().replace(' ', '-')
        override = conn.execute(
            "SELECT config_json FROM thresholds WHERE scope_kind = 'field' AND (scope_target = ? OR scope_target = ?)",
            (field_name, field_key),
        ).fetchone()
        if override:
            config.update(json.loads(override['config_json']))

    if device_id:
        override = conn.execute(
            "SELECT config_json FROM thresholds WHERE scope_kind = 'sensors' AND scope_target = ?",
            (str(device_id),),
        ).fetchone()
        if override:
            config.update(json.loads(override['config_json']))
    return config


def _load_all_thresholds(conn):
    rows = conn.execute('SELECT scope_kind, scope_target, config_json FROM thresholds').fetchall()
    result = {
        'defaults': dict(DEFAULT_THRESHOLDS),
        'fields': {},
        'sensors': {},
    }
    for r in rows:
        cfg = json.loads(r['config_json'])
        kind = r['scope_kind']
        target = r['scope_target']
        if kind == 'defaults':
            result['defaults'] = cfg
        elif kind == 'field':
            result['fields'][target] = cfg
        elif kind == 'sensors':
            result['sensors'][target] = cfg

    sim_row = conn.execute("SELECT value_json FROM app_settings WHERE key = 'simulatorEnabled'").fetchone()
    result['simulatorEnabled'] = json.loads(sim_row['value_json']) if sim_row else True
    return result


@thresholds_alerts_bp.route('/api/thresholds', methods=['GET'])
def get_thresholds():
    with closing(get_db_connection()) as conn:
        return jsonify(_load_all_thresholds(conn))


@thresholds_alerts_bp.route('/api/thresholds', methods=['PUT'])
def update_thresholds():
    data = request.get_json(silent=True) or {}
    with closing(get_db_connection()) as conn, conn:
        if 'simulatorEnabled' in data and len(data) == 1:
            conn.execute(
                '''INSERT INTO app_settings (key, value_json, updated_at)
                   VALUES ('simulatorEnabled', ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP''',
                (json.dumps(bool(data['simulatorEnabled'])),),
            )
            return jsonify(_load_all_thresholds(conn))

        kind = data.get('kind')
        target = str(data.get('target', '')).strip()
        values = data.get('values')
        if kind not in ('defaults', 'field', 'sensors') or not isinstance(values, dict):
            return jsonify({'error': 'Invalid threshold payload'}), 400
        if kind != 'defaults' and not target:
            return jsonify({'error': 'Target is required for scope override'}), 400
        if kind == 'defaults':
            target = ''

        existing = conn.execute(
            'SELECT config_json FROM thresholds WHERE scope_kind = ? AND scope_target = ?',
            (kind, target),
        ).fetchone()
        base = json.loads(existing['config_json']) if existing else dict(DEFAULT_THRESHOLDS)
        merged = {**base, **values}

        conn.execute(
            '''INSERT INTO thresholds (scope_kind, scope_target, config_json, updated_at)
               VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(scope_kind, scope_target)
               DO UPDATE SET config_json = excluded.config_json, updated_at = CURRENT_TIMESTAMP''',
            (kind, target, json.dumps(merged)),
        )
        return jsonify(_load_all_thresholds(conn))


@thresholds_alerts_bp.route('/api/thresholds/reset', methods=['POST'])
def reset_thresholds():
    with closing(get_db_connection()) as conn, conn:
        # This explicit reset restores only the supported default, field, and
        # sensor demonstration scopes. Crop rows are never recreated.
        conn.execute('DELETE FROM thresholds')
        conn.execute(
            'INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES (?, ?, ?)',
            ('defaults', '', json.dumps(DEFAULT_THRESHOLDS)),
        )
        for kind, targets in SAMPLE_THRESHOLD_OVERRIDES.items():
            for target, cfg in targets.items():
                conn.execute(
                    'INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES (?, ?, ?)',
                    (kind, target, json.dumps(cfg)),
                )
        conn.execute(
            '''INSERT INTO app_settings (key, value_json, updated_at)
               VALUES ('simulatorEnabled', 'true', CURRENT_TIMESTAMP)
               ON CONFLICT(key) DO UPDATE SET value_json = 'true', updated_at = CURRENT_TIMESTAMP'''
        )
        return jsonify(_load_all_thresholds(conn))


@thresholds_alerts_bp.route('/api/alerts', methods=['GET'])
def list_alerts():
    status = request.args.get('status')
    limit = min(max(request.args.get('limit', 100, type=int), 1), 500)
    with closing(get_db_connection()) as conn:
        if status and status in VALID_ALERT_STATUSES:
            rows = conn.execute(
                'SELECT * FROM alerts WHERE status = ? ORDER BY id DESC LIMIT ?',
                (status, limit),
            ).fetchall()
        else:
            rows = conn.execute('SELECT * FROM alerts ORDER BY id DESC LIMIT ?', (limit,)).fetchall()
    return jsonify([dict(r) for r in rows])


@thresholds_alerts_bp.route('/api/alerts', methods=['POST'])
def create_alert():
    data = request.get_json(silent=True) or {}
    sensor_type = str(data.get('sensor_type', 'system')).strip()
    field_name = str(data.get('field_name', 'All')).strip()
    category = str(data.get('category', 'General')).strip()
    severity = str(data.get('severity', 'warning')).strip()
    message = str(data.get('message', '')).strip()
    if severity not in VALID_SEVERITIES or not message:
        return jsonify({'error': 'Invalid alert payload'}), 400

    with closing(get_db_connection()) as conn, conn:
        cursor = conn.execute(
            '''INSERT INTO alerts (sensor_type, field_name, category, severity, message, value, threshold_value)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (sensor_type, field_name, category, severity, message, data.get('value'), data.get('threshold_value')),
        )
        row = conn.execute('SELECT * FROM alerts WHERE id = ?', (cursor.lastrowid,)).fetchone()
    return jsonify(dict(row)), 201


@thresholds_alerts_bp.route('/api/alerts/<int:alert_id>', methods=['PATCH'])
def update_alert_status(alert_id):
    data = request.get_json(silent=True) or {}
    status = str(data.get('status', '')).strip()
    if status not in VALID_ALERT_STATUSES:
        return jsonify({'error': 'Invalid alert status'}), 400

    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT * FROM alerts WHERE id = ?', (alert_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Alert not found'}), 404
        if status == 'acknowledged':
            conn.execute(
                "UPDATE alerts SET status = 'acknowledged', acknowledged_at = CURRENT_TIMESTAMP WHERE id = ?",
                (alert_id,),
            )
        elif status == 'resolved':
            conn.execute(
                "UPDATE alerts SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
                (alert_id,),
            )
        else:
            conn.execute("UPDATE alerts SET status = 'active' WHERE id = ?", (alert_id,))
        row = conn.execute('SELECT * FROM alerts WHERE id = ?', (alert_id,)).fetchone()
    return jsonify(dict(row))
