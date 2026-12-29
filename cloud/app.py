#!/usr/bin/env python3
"""
Smart Agriculture & Precision Farming Management System
Backend API Server (Flask)
"""
import os
import sqlite3
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
import db
from db import get_db_connection, init_db
from readings import readings_bp
from devices import devices_bp
from fields import fields_bp
from thresholds_alerts import thresholds_alerts_bp
from operations import operations_bp

app = Flask(__name__)

BASE_DIR = db.BASE_DIR
DATABASE = db.DATABASE

# Allow the frontend (running on a different server/origin) to call this API.
CORS_ORIGINS = os.environ.get('CORS_ORIGINS', '*')
CORS(app, resources={r'/api/*': {'origins': CORS_ORIGINS.split(',')}})


@app.route('/health')
def health():
    """Health check endpoint."""
    return jsonify({'status': 'ok'})


@app.route('/api/login', methods=['POST'])
def api_login():
    """API endpoint for user login."""
    data = request.get_json(silent=True) or {}
    username = str(data.get('username', '')).strip()
    password = str(data.get('password', '')).strip()

    if not username or not password:
        return jsonify({'success': False, 'error': 'Username and password are required'}), 400

    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
    user = cursor.fetchone()
    conn.close()

    if user and check_password_hash(user['password'], password):
        safe_user = dict(user)
        safe_user.pop('password', None)
        return jsonify({'success': True, 'user': safe_user}), 200
    else:
        return jsonify({'success': False, 'error': 'Invalid credentials'}), 401


@app.route('/api/register', methods=['POST'])
def api_register():
    """API endpoint for user registration."""
    data = request.get_json(silent=True) or {}
    username = str(data.get('username', '')).strip()
    password = str(data.get('password', '')).strip()
    email = str(data.get('email', '')).strip()

    if not username or not password or not email:
        return jsonify({'success': False, 'error': 'Username, password and email are required'}), 400

    hashed_password = generate_password_hash(password)

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO users (username, password, email) VALUES (?, ?, ?)',
            (username, hashed_password, email)
        )
        conn.commit()
        user_id = cursor.lastrowid
        return jsonify({'success': True, 'user_id': user_id}), 201
    except sqlite3.IntegrityError:
        return jsonify({'success': False, 'error': 'Username already exists'}), 409
    finally:
        conn.close()

app.register_blueprint(readings_bp)
app.register_blueprint(devices_bp)
app.register_blueprint(fields_bp)
app.register_blueprint(thresholds_alerts_bp)
app.register_blueprint(operations_bp)

from insights import insights_bp
app.register_blueprint(insights_bp)

from sensor_mode import sensor_mode_bp
app.register_blueprint(sensor_mode_bp)

# Ensure database tables and defaults exist even when imported by WSGI/test runners.
init_db()

# Serve the web pages from the same server as the API
@app.route('/', defaults={'path': 'login.html'})
@app.route('/<path:path>')
def serve_frontend(path):
    return send_from_directory(os.path.join(BASE_DIR, 'frontend'), path)


# First run only: add 7 days of simulated history
conn = get_db_connection()
fresh = conn.execute('SELECT COUNT(*) FROM sensor_readings').fetchone()[0] == 0
conn.close()
if fresh:
    import seed_history


if __name__ == '__main__':
    # Ensure required directories exist
    os.makedirs(os.path.join(BASE_DIR, 'database'), exist_ok=True)
    os.makedirs(os.path.join(BASE_DIR, 'uploads'), exist_ok=True)
    os.makedirs(os.path.join(BASE_DIR, 'logs'), exist_ok=True)

    # Initialize database
    init_db()

    # Configure app for development
    app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'your-secret-key-change-in-production')

    # Run the backend API server
    port = int(os.environ.get('BACKEND_PORT', '5001'))
    print("Starting AgriSmart Backend API Server...")
    print(f"API running at http://localhost:{port}/api")
    app.run(host='0.0.0.0', port=port, debug=True)
