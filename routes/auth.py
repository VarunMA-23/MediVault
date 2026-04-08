"""
Authentication routes for MediVault.
Handles user registration and login with JWT tokens.
"""

from flask import Blueprint, request, jsonify, current_app
from models.user import create_user, find_user_by_email, create_emergency_profile
import bcrypt
import jwt
from datetime import datetime, timedelta, timezone

auth_bp = Blueprint('auth', __name__)


@auth_bp.route('/register', methods=['POST'])
def register():
    """Register a new user (patient or doctor)."""
    data = request.get_json()

    # Validate required fields
    required = ['name', 'email', 'password', 'role']
    for field in required:
        if field not in data or not data[field]:
            return jsonify({'error': f'{field} is required'}), 400

    # Validate role
    if data['role'] not in ['patient', 'doctor']:
        return jsonify({'error': 'Role must be "patient" or "doctor"'}), 400

    if data['role'] == 'doctor' and not data.get('clinic_address', '').strip():
        return jsonify({'error': 'clinic_address is required for doctors'}), 400

    # Check email length and format
    email = data['email'].strip().lower()
    if '@' not in email:
        return jsonify({'error': 'Invalid email format'}), 400

    # Check if user already exists
    db = current_app.db
    existing = find_user_by_email(db, email)
    if existing:
        return jsonify({'error': 'Email already registered'}), 409

    # Hash password
    password_hash = bcrypt.hashpw(
        data['password'].encode('utf-8'),
        bcrypt.gensalt()
    ).decode('utf-8')

    # Create user
    user = create_user(
        db,
        name=data['name'].strip(),
        email=email,
        password_hash=password_hash,
        role=data['role'],
        clinic_address=data.get('clinic_address', '').strip()
    )

    # If patient, create emergency profile
    if data['role'] == 'patient':
        emergency_data = {
            'full_name': data.get('full_name', data['name'].strip()),
            'unique_id': data.get('unique_id', ''),
            'mobile_number': data.get('mobile_number', ''),
            'gender': data.get('gender', ''),
            'age': data.get('age'),
            'blood_group': data.get('blood_group', ''),
            'allergies': data.get('allergies', []),
            'chronic_conditions': data.get('chronic_conditions', []),
            'current_medications': data.get('current_medications', []),
            'emergency_contact_name': data.get('emergency_contact_name', ''),
            'emergency_contact_phone': data.get('emergency_contact_phone', ''),
            'primary_care_doctor': data.get('primary_care_doctor', ''),
            'medical_notes': data.get('medical_notes', '')
        }
        create_emergency_profile(db, str(user['_id']), emergency_data)

    # Generate JWT
    token = jwt.encode({
        'user_id': str(user['_id']),
        'email': email,
        'role': data['role'],
        'name': data['name'].strip(),
        'exp': datetime.now(timezone.utc) + timedelta(
            hours=current_app.config['JWT_EXPIRATION_HOURS']
        )
    }, current_app.config['JWT_SECRET'], algorithm='HS256')

    return jsonify({
        'message': 'Registration successful',
        'token': token,
        'user': {
            'id': str(user['_id']),
            'name': data['name'].strip(),
            'email': email,
            'role': data['role'],
            'clinic_address': data.get('clinic_address', '').strip()
        }
    }), 201


@auth_bp.route('/login', methods=['POST'])
def login():
    """Authenticate user and return JWT token."""
    data = request.get_json()

    if not data or 'email' not in data or 'password' not in data:
        return jsonify({'error': 'Email and password are required'}), 400

    email = data['email'].strip().lower()
    db = current_app.db

    # Find user
    user = find_user_by_email(db, email)
    if not user:
        return jsonify({'error': 'Invalid email or password'}), 401

    # Check password
    if not bcrypt.checkpw(
        data['password'].encode('utf-8'),
        user['password_hash'].encode('utf-8')
    ):
        return jsonify({'error': 'Invalid email or password'}), 401

    # Generate JWT
    token = jwt.encode({
        'user_id': str(user['_id']),
        'email': email,
        'role': user['role'],
        'name': user['name'],
        'exp': datetime.now(timezone.utc) + timedelta(
            hours=current_app.config['JWT_EXPIRATION_HOURS']
        )
    }, current_app.config['JWT_SECRET'], algorithm='HS256')

    return jsonify({
        'message': 'Login successful',
        'token': token,
        'user': {
            'id': str(user['_id']),
            'name': user['name'],
            'email': email,
            'role': user['role']
        }
    }), 200
