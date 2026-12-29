"""Analytics, dashboard and event data, calculated in Python."""
import csv, io
from contextlib import closing
from flask import Blueprint, Response, jsonify, request
from db import get_db_connection

insights_bp = Blueprint('insights', __name__)


def field_names(conn):
    """Simulator letters A-D are the first four registered fields."""
    rows = conn.execute('SELECT name FROM fields ORDER BY id LIMIT 4').fetchall()
    return dict(zip('ABCD', (r['name'] for r in rows)))


def summarise(hours, only=''):
    since, size = f'-{hours} hours', hours * 150  # about 24 points
    with closing(get_db_connection()) as conn:
        names = field_names(conn)
        series, latest, temps = {}, {}, []
        for r in conn.execute(
                "SELECT field_name f, sensor_type s, AVG(value) a, MAX(value) m, "
                "CAST(strftime('%s', created_at) AS INTEGER) / ? t FROM sensor_readings "
                "WHERE created_at >= datetime('now', ?) AND sensor_type IN "
                "('soil_moisture', 'air_temperature') GROUP BY f, s, t ORDER BY t",
                (size, since)):
            name = names.get(r['f'], r['f'])
            if only and name != only:
                continue
            if r['s'] == 'soil_moisture':
                series.setdefault(name, []).append(round(r['a'], 1))
                latest[name] = round(r['a'], 1)
            else:
                temps.append(r['m'])

        def counts(sql, *args):
            return {r[0]: r[1] for r in conn.execute(sql, args)}

        return {
            'fields': list(names.values()),
            'moisture': series,
            'latest': latest,
            'average': round(sum(latest.values()) / len(latest), 1) if latest else None,
            'peakTemp': max(temps) if temps else None,
            'events': counts("SELECT category, COUNT(*) FROM alerts WHERE created_at >= "
                             "datetime('now', ?) GROUP BY category", since),
            'devices': counts('SELECT status, COUNT(*) FROM devices GROUP BY status'),
            'irrigation': counts(
                "SELECT date(created_at), SUM(CAST(duration AS INTEGER)) FROM operations_history "
                "WHERE duration LIKE '% min' AND created_at >= datetime('now', ?) "
                "GROUP BY 1", since),
        }


def recent_events(status='active', limit=50):
    with closing(get_db_connection()) as conn:
        names = field_names(conn)
        rows = [dict(r) for r in conn.execute(
            'SELECT * FROM alerts WHERE status = ? ORDER BY id DESC LIMIT ?', (status, limit))]
        total = conn.execute('SELECT COUNT(*) FROM alerts WHERE status = ?', (status,)).fetchone()[0]
    for row in rows:
        letter = row['field_name']
        if letter in names:
            row['field_name'] = names[letter]
            row['message'] = row['message'].replace(f'Field {letter} ', f'{names[letter]}: ')
    return {'total': total, 'events': rows}


def hours_arg():
    return min(max(request.args.get('hours', 24, type=int), 1), 168)


@insights_bp.route('/api/analytics')
def analytics():
    return jsonify(summarise(hours_arg(), request.args.get('field', '')))


@insights_bp.route('/api/analytics/export')
def export():
    data = summarise(hours_arg(), request.args.get('field', ''))
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(['field', 'latest_moisture_percent'])
    writer.writerows(data['latest'].items())
    return Response(out.getvalue(), mimetype='text/csv',
                    headers={'Content-Disposition': 'attachment; filename=analytics.csv'})


@insights_bp.route('/api/events')
def events():
    return jsonify(recent_events(request.args.get('status', 'active')))


@insights_bp.route('/api/analytics/detail')
def analytics_detail():
    hours, only = hours_arg(), request.args.get('field', '')
    since, size = f'-{hours} hours', hours * 150
    with closing(get_db_connection()) as conn:
        names = field_names(conn)
        rows = conn.execute(
            "SELECT field_name f, sensor_type s, CAST(strftime('%s', created_at) AS INTEGER) / ? t, "
            "AVG(value) a, MIN(value) lo, MAX(value) hi, SUM(value) total, COUNT(*) n, "
            "strftime('%H', created_at, 'localtime') h FROM sensor_readings "
            "WHERE created_at >= datetime('now', ?) GROUP BY f, s, t ORDER BY t", (size, since)).fetchall()

        def pairs(sql, *args):
            return {r[0]: r[1] for r in conn.execute(sql, args)}

        all_fields = [r['name'] for r in conn.execute('SELECT name FROM fields ORDER BY id')]
        letter = next((k for k, v in names.items() if v == only), only)
        where = "created_at >= datetime('now', ?)" + (' AND field_name IN (?, ?)' if only else '')
        args = (since, only, letter) if only else (since,)
        events = pairs(f'SELECT category, COUNT(*) FROM alerts WHERE {where} GROUP BY 1', *args)
        statuses = pairs(f'SELECT status, COUNT(*) FROM alerts WHERE {where} GROUP BY 1', *args)
        devices = pairs("SELECT status, COUNT(*) FROM devices WHERE ? IN ('', field) GROUP BY 1", only)
        irrigation = pairs(
            "SELECT date(created_at), SUM(CAST(duration AS INTEGER)) FROM operations_history "
            "WHERE duration LIKE '% min' AND created_at >= datetime('now', '-7 days') "
            "AND (? = '' OR field_name = ? OR field_name LIKE ? || ' (%') GROUP BY 1", only, only, only)
    buckets, moisture, motion, peak = {}, {}, {}, None
    for r in rows:
        name = names.get(r['f'], r['f'])
        if only and name != only:
            continue
        sensor = r['s']
        buckets.setdefault(sensor, {}).setdefault(r['t'], []).append((r['a'], r['n']))
        if sensor == 'soil_moisture':
            moisture.setdefault(name, {})[r['t']] = r['a']
        elif sensor == 'motion':
            motion[r['h']] = motion.get(r['h'], 0) + int(r['total'])
        elif sensor == 'air_temperature' and (peak is None or r['hi'] > peak['value']):
            peak = {'value': r['hi'], 'field': name}

    def merged(sensor):
        return [[t, round(sum(a * n for a, n in v) / sum(n for _, n in v), 1)]
                for t, v in sorted(buckets.get(sensor, {}).items())]

    light = merged('light')
    latest = {n: round(v[max(v)], 1) for n, v in moisture.items()}
    return jsonify({
        'fields': all_fields,
        'moisture': {n: [[t, round(v[t], 1)] for t in sorted(v)] for n, v in moisture.items()},
        'latest': latest,
        'average': round(sum(latest.values()) / len(latest), 1) if latest else None,
        'peak': peak,
        'sunHours': round(sum(1 for _, v in light if v > 10000) * size / 3600, 1),
        'nutrients': {k: merged('soil_' + k) for k in ('nitrogen', 'phosphorus', 'potassium', 'ph')},
        'temperature': merged('air_temperature'), 'light': light,
        'motion': dict(sorted(motion.items())), 'events': events, 'statuses': statuses,
        'devices': devices, 'irrigation': dict(sorted(irrigation.items()))})


@insights_bp.route('/api/analytics/report')
def analytics_report():
    hours, only = hours_arg(), request.args.get('field', '')
    since = f'-{hours} hours'
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(['hour', 'field', 'measure', 'average', 'minimum', 'maximum', 'count'])
    with closing(get_db_connection()) as conn:
        names = field_names(conn)
        for r in conn.execute(
                "SELECT strftime('%Y-%m-%d %H:00', created_at, 'localtime') h, field_name f, sensor_type s, "
                "ROUND(AVG(value), 1), MIN(value), MAX(value), COUNT(*) FROM sensor_readings "
                "WHERE created_at >= datetime('now', ?) GROUP BY h, f, s ORDER BY h, f, s", (since,)):
            name = names.get(r['f'], r['f'])
            if not only or name == only:
                writer.writerow([r['h'], name, r['s'], *tuple(r)[3:]])
        for r in conn.execute(
                "SELECT strftime('%Y-%m-%d %H:00', created_at, 'localtime') h, field_name f, category c, "
                "COUNT(*) n FROM alerts WHERE created_at >= datetime('now', ?) GROUP BY h, f, c", (since,)):
            name = names.get(r['f'], r['f'])
            if not only or name == only:
                writer.writerow([r['h'], name, 'event: ' + r['c'], '', '', '', r['n']])
    return Response(out.getvalue(), mimetype='text/csv',
                    headers={'Content-Disposition': 'attachment; filename=analytics_report.csv'})
