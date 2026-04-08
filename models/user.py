"""
MongoDB model helpers for MediVault.
Only stores: users, access_logs, appointments (metadata only).
NO medical data is ever stored in the database.
"""

from datetime import datetime, timezone


def create_user(db, name, email, password_hash, role, clinic_address=''):
    """Create a new user document."""
    user = {
        'name': name,
        'email': email,
        'password_hash': password_hash,
        'role': role,  # 'patient' or 'doctor'
        'clinic_address': clinic_address,
        'created_at': datetime.now(timezone.utc)
    }
    result = db.users.insert_one(user)
    user['_id'] = result.inserted_id
    return user


def find_user_by_email(db, email):
    """Find a user by email address."""
    return db.users.find_one({'email': email})


def find_user_by_id(db, user_id):
    """Find a user by their ObjectId."""
    from bson import ObjectId
    return db.users.find_one({'_id': ObjectId(user_id)})


def get_doctors(db):
    """Get all doctors (for patient sharing UI)."""
    doctors = db.users.find({'role': 'doctor'}, {'password_hash': 0})
    return list(doctors)


def log_access(db, doctor_id, patient_id, purpose, categories_shared, record_id=None):
    """Log a data access/sharing event (metadata only)."""
    log_entry = {
        'doctor_id': doctor_id,
        'patient_id': patient_id,
        'record_id': record_id,
        'purpose': purpose,
        'categories_shared': categories_shared,
        'timestamp': datetime.now(timezone.utc)
    }
    return db.access_logs.insert_one(log_entry)


def get_patient_audit_logs(db, patient_id):
    """Get all audit logs for a specific patient."""
    from bson import ObjectId
    logs = db.access_logs.find(
        {'patient_id': patient_id}
    ).sort('timestamp', -1)
    return list(logs)


def create_appointment(db, patient_id, doctor_id, status='pending'):
    """Create an appointment record."""
    appointment = {
        'patient_id': patient_id,
        'doctor_id': doctor_id,
        'status': status,
        'created_at': datetime.now(timezone.utc)
    }
    return db.appointments.insert_one(appointment)


def create_emergency_profile(db, user_id, profile_data):
    """Create an emergency medical profile for a user."""
    # Ensure user_id is stored as string for consistent querying
    user_id_str = str(user_id) if user_id else ''
    profile = {
        'user_id': user_id_str,
        'full_name': profile_data.get('full_name', ''),
        'unique_id': profile_data.get('unique_id', ''),
        'mobile_number': profile_data.get('mobile_number', ''),
        'gender': profile_data.get('gender', ''),
        'age': profile_data.get('age'),
        'blood_group': profile_data.get('blood_group', ''),
        'allergies': profile_data.get('allergies', []),
        'chronic_conditions': profile_data.get('chronic_conditions', []),
        'current_medications': profile_data.get('current_medications', []),
        'emergency_contact_name': profile_data.get('emergency_contact_name', ''),
        'emergency_contact_phone': profile_data.get('emergency_contact_phone', ''),
        'primary_care_doctor': profile_data.get('primary_care_doctor', ''),
        'medical_notes': profile_data.get('medical_notes', ''),
        'created_at': datetime.now(timezone.utc),
        'updated_at': datetime.now(timezone.utc)
    }
    result = db.emergency_profiles.insert_one(profile)
    profile['_id'] = result.inserted_id
    return profile


def get_emergency_profile(db, user_id):
    """Get emergency profile for a user."""
    # user_id is stored as string, so query with string
    profile = db.emergency_profiles.find_one({'user_id': str(user_id)})
    if profile and '_id' in profile:
        profile['_id'] = str(profile['_id'])
    return profile


def update_emergency_profile(db, user_id, profile_data):
    """Update an existing emergency profile."""
    # user_id is stored as string, so query with string
    update_fields = {
        'updated_at': datetime.now(timezone.utc)
    }
    allowed_fields = [
        'full_name', 'unique_id', 'mobile_number', 'gender', 'age',
        'blood_group', 'allergies', 'chronic_conditions', 'current_medications',
        'emergency_contact_name', 'emergency_contact_phone',
        'primary_care_doctor', 'medical_notes'
    ]
    for field in allowed_fields:
        if field in profile_data:
            update_fields[field] = profile_data[field]
    db.emergency_profiles.update_one(
        {'user_id': str(user_id)},
        {'$set': update_fields}
    )
    return get_emergency_profile(db, user_id)
