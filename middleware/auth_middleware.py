"""
JWT authentication middleware for MediVault.
Provides decorators for route protection and role-based access.
"""

import jwt
from functools import wraps
from flask import request, jsonify, current_app
from bson import ObjectId


def token_required(f):
    """Decorator that requires a valid JWT token."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None

        # Check Authorization header
        if 'Authorization' in request.headers:
            auth_header = request.headers['Authorization']
            if auth_header.startswith('Bearer '):
                token = auth_header.split(' ')[1]

        if not token:
            return jsonify({'error': 'Authentication token is missing'}), 401

        try:
            data = jwt.decode(
                token,
                current_app.config['JWT_SECRET'],
                algorithms=['HS256']
            )
            # Attach user info to request
            current_user = {
                'user_id': data['user_id'],
                'email': data['email'],
                'role': data['role'],
                'name': data['name']
            }
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token has expired'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid token'}), 401

        return f(current_user, *args, **kwargs)

    return decorated


def role_required(role):
    """Decorator that requires a specific role."""
    def decorator(f):
        @wraps(f)
        def decorated(current_user, *args, **kwargs):
            if current_user['role'] != role:
                return jsonify({'error': f'Access denied. {role} role required.'}), 403
            return f(current_user, *args, **kwargs)
        return decorated
    return decorator
