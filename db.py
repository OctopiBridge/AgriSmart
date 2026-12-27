"""Shared SQLite database connection, schema initialization, and seed data."""
import json
import math
import os
import sqlite3
from datetime import datetime, timedelta, timezone

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATABASE = r'D:\Projects\AgriSmart_DB_Recovery\app_staging_20261227.db'

DEFAULT_DEVICE_TYPES = [
    {
        'id': 'soil-moisture',
        'name': 'Soil Moisture',
        'defaultUnit': '%',
        'active': True,
        'fields': ['North Field', 'Rice Plot', 'Chilli Plot'],
        'readings': [{'key': 'moisture', 'label': 'Soil moisture', 'unit': '%', 'precision': 0}],
    },
    {
        'id': 'soil-nutrient',
        'name': 'Soil Nutrient',
        'defaultUnit': 'mg/kg / pH',
        'active': True,
        'fields': ['Rice Plot', 'Chilli Plot'],
        'readings': [
            {'key': 'nitrogen', 'label': 'Nitrogen (N)', 'unit': 'mg/kg', 'precision': 1},
            {'key': 'phosphorus', 'label': 'Phosphorus (P)', 'unit': 'mg/kg', 'precision': 1},
            {'key': 'potassium', 'label': 'Potassium (K)', 'unit': 'mg/kg', 'precision': 1},
            {'key': 'ph', 'label': 'pH', 'unit': 'pH', 'precision': 1},
        ],
    },
    {
        'id': 'air-temperature',
        'name': 'Air Temperature',
        'defaultUnit': '°C',
        'active': True,
        'fields': ['North Field', 'Greenhouse 1', 'Chilli Plot'],
        'readings': [{'key': 'temperature', 'label': 'Air temperature', 'unit': '°C', 'precision': 1}],
    },
    {
        'id': 'light',
        'name': 'Light',
        'defaultUnit': 'lux',
        'active': True,
        'fields': ['Greenhouse 1', 'Rice Plot'],
        'readings': [{'key': 'illuminance', 'label': 'Illuminance', 'unit': 'lux', 'precision': 0}],
    },
    {
        'id': 'motion',
        'name': 'Motion',
        'defaultUnit': 'events',
        'active': True,
        'fields': ['North Field', 'Greenhouse 1'],
        'readings': [{'key': 'motionCount', 'label': 'Motion count', 'unit': 'events', 'precision': 0}],
    },
]

DEFAULT_THRESHOLDS = {
    'soilCritical': 20,
    'soilLow': 30,
    'soilHigh': 90,
    'nMin': 20,
    'nMax': 50,
    'pMin': 10,
    'pMax': 35,
    'kMin': 15,
    'kMax': 45,
    'phMin': 5.5,
    'phMax': 7.0,
    'tempLow': 10,
    'tempHigh': 40,
    'motionCount': 3,
    'motionWindow': 5,
    'lightNightLux': 50,
    'lightDayLux': 500,
    'nightStart': '18:00',
    'nightEnd': '06:00',
    'offlineTimeout': 30,
}

SAMPLE_THRESHOLD_OVERRIDES = {
    'crop': {
        'rice': {
            **DEFAULT_THRESHOLDS,
            'soilCritical': 24, 'soilLow': 34, 'soilHigh': 88,
            'nMin': 18, 'nMax': 48, 'pMin': 9, 'pMax': 32,
            'kMin': 14, 'kMax': 42, 'phMin': 5.2, 'phMax': 6.8,
            'tempLow': 12, 'tempHigh': 38, 'lightNightLux': 45,
            'lightDayLux': 480, 'nightStart': '18:30', 'nightEnd': '05:45',
            'offlineTimeout': 25,
        },
        'chilli': {
            **DEFAULT_THRESHOLDS,
            'soilCritical': 18, 'soilLow': 28, 'soilHigh': 85,
            'nMin': 24, 'nMax': 55, 'pMin': 12, 'pMax': 38,
            'kMin': 20, 'kMax': 50, 'phMin': 5.8, 'phMax': 6.8,
            'tempLow': 14, 'tempHigh': 36, 'lightNightLux': 60,
            'lightDayLux': 550, 'nightStart': '19:00', 'nightEnd': '06:00',
            'offlineTimeout': 20,
        },
    },
    'field': {
        'north-field': {**DEFAULT_THRESHOLDS, 'soilCritical': 22, 'soilLow': 32},
    },
    'sensors': {
        'SM-001': {**DEFAULT_THRESHOLDS, 'soilCritical': 19, 'soilLow': 29, 'soilHigh': 89, 'offlineTimeout': 15},
    },
}

DEFAULT_OPERATION_FIELDS = [
    {'name': 'Field A (Tomato)', 'startedAt': None},
    {'name': 'Field B (Chilli)', 'startedAt': None},
    {'name': 'Field C (Rice)', 'startedAt': None},
    {'name': 'Field D (Mixed vegetables)', 'startedAt': None},
]

DEFAULT_FIELDS = [
    {'name': 'North Field', 'plants': 'Tomato, Lettuce', 'description': 'Primary open-field vegetable and moisture monitoring zone.'},
    {'name': 'Rice Plot', 'plants': 'Rice (Paddy)', 'description': 'Irrigated paddy cultivation plot with NPK and moisture sensors.'},
    {'name': 'Chilli Plot', 'plants': 'Chilli', 'description': 'High-value chilli crop bed with drip irrigation.'},
    {'name': 'Greenhouse 1', 'plants': 'Tomato, Basil, Pepper', 'description': 'Controlled-environment greenhouse for temperature and light monitoring.'},
]


def _make_sample_device(device_id, name, type_id, field, status, current, mins_ago):
    now = datetime.now(timezone.utc)
    history = []
    for i in range(8):
        ts = (now - timedelta(hours=7 - i)).isoformat().replace('+00:00', 'Z')
        readings = {
            k: round(v + math.sin(i + j) * max(1.0, abs(v) * 0.08), 1)
            for j, (k, v) in enumerate(current.items())
        }
        history.append({'timestamp': ts, 'readings': readings})
    last_seen = (now - timedelta(minutes=mins_ago)).isoformat().replace('+00:00', 'Z')
    return {
        'id': device_id,
        'name': name,
        'type_id': type_id,
        'field': field,
        'status': status,
        'readings': current,
        'history': history,
        'last_seen': last_seen,
    }


def _sample_devices():
    return [
        _make_sample_device('SM-001', 'North Field Moisture A1', 'soil-moisture', 'North Field', 'Active', {'moisture': 42}, 35),
        _make_sample_device('SM-002', 'Rice Bed Moisture B2', 'soil-moisture', 'Rice Plot', 'Active', {'moisture': 27}, 24),
        _make_sample_device('SN-003', 'Rice Nutrient Probe C3', 'soil-nutrient', 'Rice Plot', 'Maintenance', {'nitrogen': 31.2, 'phosphorus': 18.4, 'potassium': 26.7, 'ph': 6.4}, 20),
        _make_sample_device('SN-004', 'Chilli Nutrient Probe D4', 'soil-nutrient', 'Chilli Plot', 'Active', {'nitrogen': 42.1, 'phosphorus': 22.3, 'potassium': 35.8, 'ph': 6.8}, 15),
        _make_sample_device('AT-005', 'Greenhouse Temperature E5', 'air-temperature', 'Greenhouse 1', 'Active', {'temperature': 28.4}, 30),
        _make_sample_device('AT-006', 'Chilli Air Monitor F6', 'air-temperature', 'Chilli Plot', 'Offline', {'temperature': 31.2}, 90),
        _make_sample_device('LI-007', 'Greenhouse Light G7', 'light', 'Greenhouse 1', 'Active', {'illuminance': 1240}, 10),
        _make_sample_device('MO-008', 'North Field Motion H8', 'motion', 'North Field', 'Inactive', {'motionCount': 1}, 45),
        _make_sample_device('SM-009', 'Chilli Bed Moisture I9', 'soil-moisture', 'Chilli Plot', 'Active', {'moisture': 36}, 16),
    ]


def get_db_connection():
    """Create a SQLite connection with row factory enabled."""
    os.makedirs(os.path.dirname(DATABASE), exist_ok=True)
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON')
    return conn


def _migrate_sensor_reading_device_columns(conn):
    """Add nullable device attribution columns without rebuilding existing readings."""
    columns = {
        row['name']
        for row in conn.execute('PRAGMA table_info(sensor_readings)').fetchall()
    }
    if 'device_id' not in columns:
        conn.execute('ALTER TABLE sensor_readings ADD COLUMN device_id TEXT')
    if 'metric_key' not in columns:
        conn.execute('ALTER TABLE sensor_readings ADD COLUMN metric_key TEXT')
    conn.execute(
        '''CREATE INDEX IF NOT EXISTS idx_sensor_readings_device_history
           ON sensor_readings (device_id, created_at DESC, id DESC)'''
    )


def init_db():
    """Initialize all database tables and seed defaults if empty."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor()

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                email TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS farms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                farm_name TEXT NOT NULL,
                location TEXT,
                size REAL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id)
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sensor_type TEXT NOT NULL,
                field_name TEXT NOT NULL,
                value REAL NOT NULL,
                source TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                device_id TEXT,
                metric_key TEXT
            )
        ''')

        # Existing databases are upgraded in place; old rows retain NULL attribution.
        _migrate_sensor_reading_device_columns(conn)

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS device_types (
                id TEXT PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                default_unit TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                fields_json TEXT NOT NULL,
                readings_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS devices (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type_id TEXT NOT NULL,
                field TEXT NOT NULL,
                status TEXT NOT NULL,
                readings_json TEXT NOT NULL,
                history_json TEXT NOT NULL,
                last_seen TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (type_id) REFERENCES device_types (id)
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS thresholds (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scope_kind TEXT NOT NULL,
                scope_target TEXT NOT NULL,
                config_json TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (scope_kind, scope_target)
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sensor_type TEXT NOT NULL,
                field_name TEXT NOT NULL,
                category TEXT NOT NULL,
                severity TEXT NOT NULL,
                message TEXT NOT NULL,
                value REAL,
                threshold_value REAL,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                acknowledged_at TIMESTAMP,
                resolved_at TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS operations_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                tank INTEGER NOT NULL DEFAULT 72,
                light INTEGER NOT NULL DEFAULT 0,
                alarm_status TEXT NOT NULL DEFAULT 'Armed, idle',
                fields_json TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS operations_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                field_name TEXT NOT NULL,
                operation_type TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'manual',
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL DEFAULT '–',
                duration TEXT NOT NULL DEFAULT 'Active',
                performed_by TEXT NOT NULL,
                status TEXT NOT NULL,
                notes TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        cursor.execute('''
            CREATE TABLE IF NOT EXISTS fields (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                plants TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        # Migrate existing fields table if plants column is missing
        field_cols = {r['name'] for r in cursor.execute('PRAGMA table_info(fields)').fetchall()}
        if 'plants' not in field_cols:
            cursor.execute("ALTER TABLE fields ADD COLUMN plants TEXT NOT NULL DEFAULT ''")

        # Seed device_types if empty
        if cursor.execute('SELECT COUNT(*) FROM device_types').fetchone()[0] == 0:
            for dt in DEFAULT_DEVICE_TYPES:
                cursor.execute(
                    '''INSERT INTO device_types (id, name, default_unit, active, fields_json, readings_json)
                       VALUES (?, ?, ?, ?, ?, ?)''',
                    (dt['id'], dt['name'], dt['defaultUnit'], 1 if dt['active'] else 0,
                     json.dumps(dt['fields']), json.dumps(dt['readings']))
                )

        # Seed devices if empty
        if cursor.execute('SELECT COUNT(*) FROM devices').fetchone()[0] == 0:
            for dev in _sample_devices():
                cursor.execute(
                    '''INSERT INTO devices (id, name, type_id, field, status, readings_json, history_json, last_seen)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
                    (dev['id'], dev['name'], dev['type_id'], dev['field'], dev['status'],
                     json.dumps(dev['readings']), json.dumps(dev['history']), dev['last_seen'])
                )

        # Seed thresholds if empty
        if cursor.execute('SELECT COUNT(*) FROM thresholds').fetchone()[0] == 0:
            cursor.execute(
                'INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES (?, ?, ?)',
                ('defaults', '', json.dumps(DEFAULT_THRESHOLDS))
            )
            for kind, targets in SAMPLE_THRESHOLD_OVERRIDES.items():
                for target, cfg in targets.items():
                    cursor.execute(
                        'INSERT INTO thresholds (scope_kind, scope_target, config_json) VALUES (?, ?, ?)',
                        (kind, target, json.dumps(cfg))
                    )

        # Seed simulatorEnabled setting if missing
        cursor.execute(
            'INSERT OR IGNORE INTO app_settings (key, value_json) VALUES (?, ?)',
            ('simulatorEnabled', json.dumps(True))
        )

        # Seed operations_state if missing
        cursor.execute(
            '''INSERT OR IGNORE INTO operations_state (id, tank, light, alarm_status, fields_json)
               VALUES (1, 72, 0, 'Armed, idle', ?)''',
            (json.dumps(DEFAULT_OPERATION_FIELDS),)
        )

        # Seed fields if empty
        if cursor.execute('SELECT COUNT(*) FROM fields').fetchone()[0] == 0:
            for fld in DEFAULT_FIELDS:
                cursor.execute(
                    'INSERT INTO fields (name, plants, description) VALUES (?, ?, ?)',
                    (fld['name'], fld['plants'], fld['description'])
                )

        conn.commit()
    finally:
        conn.close()
