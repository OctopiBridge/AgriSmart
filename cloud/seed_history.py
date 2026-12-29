"""Add 7 days of hourly simulated history for every registered device."""
import json, math, random
from datetime import datetime, timedelta, timezone
from db import get_db_connection
from readings import DEVICE_SENSOR_MAP

# metric: (typical value, daily swing, random noise)
PROFILE = {'moisture': (45, 8, 2), 'temperature': (28, 5, 0.6),
           'nitrogen': (35, 3, 1.5), 'phosphorus': (22, 2, 1),
           'potassium': (30, 3, 1.5), 'ph': (6.4, 0.1, 0.05)}


def value(metric, when):
    hour = (when + timedelta(hours=5.5)).hour  # Sri Lanka time
    sun = max(0, math.sin((hour - 6) / 12 * math.pi))
    if metric == 'illuminance':
        return round(sun * 40000 + random.uniform(0, 30))
    if metric == 'motionCount':
        return int(random.random() < 0.08)
    base, swing, noise = PROFILE.get(metric, (50, 5, 2))
    wave = math.sin((hour - 8) / 24 * 2 * math.pi)
    return round(base + swing * wave + random.uniform(-noise, noise), 1)


now = datetime.now(timezone.utc)
conn = get_db_connection()
with conn:
    conn.execute("DELETE FROM sensor_readings WHERE source = 'history-seed'")
    devices = conn.execute('SELECT d.id, d.type_id, d.field, t.readings_json '
                           'FROM devices d JOIN device_types t ON t.id = d.type_id').fetchall()
    for d in devices:
        metrics = [m['key'] for m in json.loads(d['readings_json'])]
        history = []
        for hours_ago in range(167, -1, -1):
            when = now - timedelta(hours=hours_ago)
            readings = {m: value(m, when) for m in metrics}
            history.append({'timestamp': when.isoformat().replace('+00:00', 'Z'),
                            'readings': readings})
            for metric, v in readings.items():
                sensor = DEVICE_SENSOR_MAP.get((d['type_id'], metric))
                if sensor:
                    conn.execute(
                        'INSERT INTO sensor_readings (sensor_type, field_name, value, source, '
                        "created_at, device_id, metric_key) VALUES (?, ?, ?, 'history-seed', ?, ?, ?)",
                        (sensor, d['field'], v, when.strftime('%Y-%m-%d %H:%M:%S'), d['id'], metric))
        conn.execute('UPDATE devices SET history_json = ?, readings_json = ? WHERE id = ?',
                     (json.dumps(history), json.dumps(history[-1]['readings']), d['id']))
conn.close()
print(f'Added history for {len(devices)} devices')
