"""Field management CRUD routes."""
from contextlib import closing

from flask import Blueprint, jsonify, request

from cloud.db import get_db_connection

fields_bp = Blueprint('fields', __name__)


def _row_to_field(row):
    return {
        'id': row['id'],
        'name': row['name'],
        'plants': row['plants'] or '',
        'description': row['description'] or '',
        'createdAt': row['created_at'],
        'updatedAt': row['updated_at'],
    }


@fields_bp.route('/api/fields', methods=['GET'])
def list_fields():
    with closing(get_db_connection()) as conn:
        rows = conn.execute('SELECT * FROM fields ORDER BY id ASC').fetchall()
    return jsonify([_row_to_field(r) for r in rows])


@fields_bp.route('/api/fields', methods=['POST'])
def create_field():
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).strip()
    plants = str(data.get('plants', '')).strip()
    description = str(data.get('description', '')).strip()

    if not name:
        return jsonify({'error': 'Field name is required'}), 400

    with closing(get_db_connection()) as conn, conn:
        dup = conn.execute(
            'SELECT id FROM fields WHERE LOWER(name) = LOWER(?)',
            (name,),
        ).fetchone()
        if dup:
            return jsonify({'error': 'A field with this name already exists'}), 409

        cursor = conn.execute(
            'INSERT INTO fields (name, plants, description) VALUES (?, ?, ?)',
            (name, plants, description),
        )
        row = conn.execute('SELECT * FROM fields WHERE id = ?', (cursor.lastrowid,)).fetchone()
    return jsonify(_row_to_field(row)), 201


@fields_bp.route('/api/fields/<int:field_id>', methods=['PUT'])
def update_field(field_id):
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).strip()
    plants = str(data.get('plants', '')).strip()
    description = str(data.get('description', '')).strip()

    if not name:
        return jsonify({'error': 'Field name is required'}), 400

    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT id FROM fields WHERE id = ?', (field_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Field not found'}), 404

        dup = conn.execute(
            'SELECT id FROM fields WHERE id != ? AND LOWER(name) = LOWER(?)',
            (field_id, name),
        ).fetchone()
        if dup:
            return jsonify({'error': 'A field with this name already exists'}), 409

        conn.execute(
            '''UPDATE fields
               SET name = ?, plants = ?, description = ?, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?''',
            (name, plants, description, field_id),
        )
        row = conn.execute('SELECT * FROM fields WHERE id = ?', (field_id,)).fetchone()
    return jsonify(_row_to_field(row))


@fields_bp.route('/api/fields/<int:field_id>', methods=['DELETE'])
def delete_field(field_id):
    with closing(get_db_connection()) as conn, conn:
        existing = conn.execute('SELECT id FROM fields WHERE id = ?', (field_id,)).fetchone()
        if not existing:
            return jsonify({'error': 'Field not found'}), 404
        conn.execute('DELETE FROM fields WHERE id = ?', (field_id,))
    return jsonify({'success': True})
