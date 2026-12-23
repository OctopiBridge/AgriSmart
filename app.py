#!/usr/bin/env python3
"""
Smart Agriculture & Precision Farming Management System
Monolithic Flask Server
"""

import os
import sqlite3
from flask import Flask, send_file, request, jsonify

app = Flask(__name__)

DATABASE = 'database/app.db'
BASE_DIR = os.path.abspath(os.path.dirname(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, 'frontend')


def get_db_connection():
    """Create database connection with row factory."""
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Initialize the database with required tables."""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Create users table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            email TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    # Create farms table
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
    
    conn.commit()
    conn.close()


@app.route('/')
def index():
    """Serve the login page as the root."""
    return send_file(os.path.join(FRONTEND_DIR, 'login.html'))


@app.route('/login')
@app.route('/login.html')
def login():
    """Serve the login page."""
    return send_file(os.path.join(FRONTEND_DIR, 'login.html'))


@app.route('/dashboard')
@app.route('/dashboard.html')
def dashboard():
    """Serve the main dashboard page."""
    return send_file(os.path.join(FRONTEND_DIR, 'dashboard.html'))


@app.route('/home')
@app.route('/home.html')
def home():
    """Serve the home (3D Farm) page."""
    return send_file(os.path.join(FRONTEND_DIR, 'home.html'))


@app.route('/common/<path:filename>')
def serve_common(filename):
    """Serve shared HTML layout partials."""
    return send_file(os.path.join(FRONTEND_DIR, 'common', filename))


@app.route('/css/<path:filename>')
def serve_css(filename):
    """Serve CSS files."""
    return send_file(os.path.join(FRONTEND_DIR, 'css', filename))


@app.route('/js/<path:filename>')
def serve_js(filename):
    """Serve JS files."""
    return send_file(os.path.join(FRONTEND_DIR, 'js', filename))


@app.route('/images/<path:filename>')
def serve_images(filename):
    """Serve image files."""
    return send_file(os.path.join(BASE_DIR, 'images', filename))


@app.route('/api/login', methods=['POST'])
def api_login():
    """API endpoint for user login."""
    data = request.get_json()
    username = data.get('username', '')
    password = data.get('password', '')
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM users WHERE username = ? AND password = ?', (username, password))
    user = cursor.fetchone()
    conn.close()
    
    if user:
        return jsonify({'success': True, 'user': dict(user)}), 200
    else:
        return jsonify({'success': False, 'error': 'Invalid credentials'}), 401


@app.route('/api/register', methods=['POST'])
def api_register():
    """API endpoint for user registration."""
    data = request.get_json()
    username = data.get('username', '')
    password = data.get('password', '')
    email = data.get('email', '')
    
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO users (username, password, email) VALUES (?, ?, ?)',
            (username, password, email)
        )
        conn.commit()
        user_id = cursor.lastrowid
        conn.close()
        return jsonify({'success': True, 'user_id': user_id}), 201
    except sqlite3.IntegrityError:
        return jsonify({'success': False, 'error': 'Username already exists'}), 409


if __name__ == '__main__':
    # Ensure database directory exists
    os.makedirs('database', exist_ok=True)
    os.makedirs('uploads', exist_ok=True)
    os.makedirs('logs', exist_ok=True)
    
    # Initialize database
    init_db()
    
    # Configure app for development
    app.config['SECRET_KEY'] = 'your-secret-key-change-in-production'
    
    # Run the monolithic server
    print("Starting Smart Agriculture & Precision Farming Management System...")
    print("Server running at http://localhost:5001")
    print("Login page available at http://localhost:5001/login")
    app.run(host='0.0.0.0', port=5001, debug=True)