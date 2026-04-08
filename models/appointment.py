"""
Appointment queue helpers for MediVault.
Stores doctor-specific appointment tokens and queue metadata.
"""

from datetime import datetime, timezone


CONSULTATION_TIME_MINUTES = 10
ACTIVE_STATUSES = ['waiting', 'in_progress']


def _active_queue_query(doctor_id):
    return {
        'doctor_id': doctor_id,
        'status': {'$in': ACTIVE_STATUSES}
    }


def get_next_token_number(db, doctor_id):
    """Return the next token number for a doctor-specific queue."""
    latest = db.appointments.find_one(
        {'doctor_id': doctor_id},
        sort=[('token_number', -1)]
    )
    return (latest['token_number'] + 1) if latest else 1


def create_appointment_token(
    db,
    patient_id,
    patient_name,
    doctor,
    reason='',
    patient_lat=None,
    patient_lng=None
):
    """Create a doctor-specific appointment token."""
    appointment = {
        'patient_id': patient_id,
        'patient_name': patient_name,
        'doctor_id': str(doctor['_id']),
        'doctor_name': doctor['name'],
        'doctor_clinic_address': doctor.get('clinic_address', ''),
        'reason': reason,
        'token_number': get_next_token_number(db, str(doctor['_id'])),
        'status': 'waiting',
        'patient_lat': patient_lat,
        'patient_lng': patient_lng,
        'created_at': datetime.now(timezone.utc),
        'updated_at': datetime.now(timezone.utc)
    }
    result = db.appointments.insert_one(appointment)
    appointment['_id'] = result.inserted_id
    return appointment


def get_active_doctor_queue(db, doctor_id):
    """Get active queue entries for a doctor."""
    return list(
        db.appointments.find(_active_queue_query(doctor_id)).sort('token_number', 1)
    )


def get_appointment_by_token(db, doctor_id, token_number):
    """Find a doctor-specific appointment by token number."""
    return db.appointments.find_one({
        'doctor_id': doctor_id,
        'token_number': token_number
    })


def get_existing_active_appointment(db, patient_id, doctor_id):
    """Return an active appointment if the patient already has one for this doctor."""
    return db.appointments.find_one({
        'patient_id': patient_id,
        'doctor_id': doctor_id,
        'status': {'$in': ACTIVE_STATUSES}
    })


def serialize_appointment(appointment, queue):
    """Serialize appointment with computed queue metadata."""
    waiting_ahead = sum(
        1 for item in queue
        if item['status'] == 'waiting' and item['token_number'] < appointment['token_number']
    )
    in_progress_exists = any(item['status'] == 'in_progress' for item in queue)

    if appointment['status'] == 'waiting':
        position = waiting_ahead + 1
        wait_minutes = waiting_ahead * CONSULTATION_TIME_MINUTES
        if in_progress_exists:
            wait_minutes += CONSULTATION_TIME_MINUTES // 2
    else:
        position = 0
        wait_minutes = 0

    return {
        'id': str(appointment.get('_id', '')),
        'patient_id': appointment['patient_id'],
        'patient_name': appointment['patient_name'],
        'doctor_id': appointment['doctor_id'],
        'doctor_name': appointment['doctor_name'],
        'doctor_clinic_address': appointment.get('doctor_clinic_address', ''),
        'reason': appointment.get('reason', ''),
        'token_number': appointment['token_number'],
        'status': appointment['status'],
        'position': position,
        'wait_minutes': wait_minutes,
        'patient_lat': appointment.get('patient_lat'),
        'patient_lng': appointment.get('patient_lng'),
        'created_at': appointment['created_at'].isoformat(),
        'updated_at': appointment['updated_at'].isoformat()
    }
