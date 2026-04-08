"""
Patient routes for MediVault.
Handles record sharing (audit logging) and AI summary proxy.
NO medical data is stored on the server.
"""

import json
from flask import Blueprint, request, jsonify, current_app
from middleware.auth_middleware import token_required, role_required
from models.user import log_access, get_patient_audit_logs, create_emergency_profile, get_emergency_profile, update_emergency_profile
from models.appointment import (
    create_appointment_token,
    get_active_doctor_queue,
    get_appointment_by_token,
    get_existing_active_appointment,
    serialize_appointment
)
import requests as http_requests

patient_bp = Blueprint('patient', __name__)


def _find_doctor_or_404(db, doctor_id):
    from models.user import find_user_by_id

    doctor = find_user_by_id(db, doctor_id)
    if not doctor or doctor.get('role') != 'doctor':
        return None
    return doctor


def _format_medications(medications):
    if not medications:
        return 'No medications recorded.'

    lines = []
    for med in medications:
        if not isinstance(med, dict):
            lines.append(str(med))
            continue

        name = med.get('name') or med.get('medication') or 'Unknown medication'
        dose = med.get('dose') or med.get('dosage') or 'dose not specified'
        duration = med.get('duration') or 'duration not specified'
        lines.append(f'- {name} | dose: {dose} | duration: {duration}')

    return '\n'.join(lines)


def _identify_abnormal_blood_values(blood_reports):
    if not blood_reports:
        return []

    ranges = {
        'hemoglobin': (12, 17.5, 'g/dL'),
        'rbc': (4.5, 5.5, 'million/uL'),
        'wbc': (4000, 11000, '/uL'),
        'platelets': (150000, 400000, '/uL'),
        'glucose': (70, 100, 'mg/dL'),
        'fasting_glucose': (70, 100, 'mg/dL'),
        'creatinine': (0.6, 1.2, 'mg/dL'),
        'cholesterol': (0, 200, 'mg/dL'),
        'total_cholesterol': (0, 200, 'mg/dL'),
        'hdl': (40, 60, 'mg/dL'),
        'ldl': (0, 100, 'mg/dL'),
        'triglycerides': (0, 150, 'mg/dL'),
        'bp_systolic': (90, 120, 'mmHg'),
        'bp_diastolic': (60, 80, 'mmHg'),
        'hba1c': (4, 5.7, '%'),
        'tsh': (0.4, 4.0, 'mIU/L'),
        'uric_acid': (3.5, 7.2, 'mg/dL'),
        'bilirubin': (0.1, 1.2, 'mg/dL'),
        'sgpt': (7, 56, 'U/L'),
        'alt': (7, 56, 'U/L'),
        'sgot': (10, 40, 'U/L'),
        'ast': (10, 40, 'U/L'),
    }

    abnormal = []
    for key, value in blood_reports.items():
        normalized_key = key.lower().replace(' ', '_')
        range_info = ranges.get(normalized_key)
        if not range_info:
            continue

        try:
            numeric_value = float(value)
        except (TypeError, ValueError):
            continue

        min_value, max_value, unit = range_info
        if numeric_value < min_value or numeric_value > max_value:
            direction = 'low' if numeric_value < min_value else 'high'
            abnormal.append(
                f'- {key}: {value} ({direction}; expected {min_value}-{max_value} {unit})'
            )

    return abnormal


def _build_ai_messages(record):
    abnormal_values = _identify_abnormal_blood_values(record.get('blood_reports') or {})
    abnormal_text = '\n'.join(abnormal_values) if abnormal_values else 'No obvious abnormal values detected from known ranges.'

    user_prompt = f"""Explain this medical report in simple bullet points for the patient.
Highlight abnormal values clearly.
Do not diagnose beyond the provided data.
Add a short note that this is supportive information and not a replacement for a doctor.

Patient Name: {record.get('patient_name', 'N/A')}
Visit Date: {record.get('date', 'N/A')}
Doctor: {record.get('doctor_name', 'N/A')}
Diagnosis: {record.get('diagnosis', 'N/A')}
Symptoms: {record.get('symptoms', 'N/A')}
Medications:
{_format_medications(record.get('medications', []))}

Blood Reports:
{json.dumps(record.get('blood_reports', {}), indent=2)}

Potentially abnormal values:
{abnormal_text}

Scan/Test Notes: {record.get('scan_notes', 'N/A')}
Doctor Observations: {record.get('observations', 'N/A')}

Return:
- Condition overview
- Important symptoms/findings
- Medication explanation
- Abnormal values to notice
- Precautions and follow-up"""

    return [
        {
            'role': 'system',
            'content': (
                'You are a careful medical record explainer. '
                'Use plain language, short bullet points, and a calm tone. '
                'Be clear about uncertainty and stay grounded in the provided data only.'
            )
        },
        {
            'role': 'user',
            'content': user_prompt
        }
    ]


def _call_ai_provider(messages):
    providers = [
        {
            'name': 'grok',
            'api_key': current_app.config.get('GROK_API_KEY'),
            'url': current_app.config.get('GROK_API_URL'),
            'model': current_app.config.get('GROK_MODEL'),
        },
        {
            'name': 'groq',
            'api_key': current_app.config.get('GROQ_API_KEY'),
            'url': current_app.config.get('GROQ_API_URL'),
            'model': current_app.config.get('GROQ_MODEL'),
        }
    ]

    configured_providers = [provider for provider in providers if provider['api_key']]
    if not configured_providers:
        return None, None, (
            'No AI provider is configured. Add GROK_API_KEY or GROQ_API_KEY to your .env file.'
        )

    errors = []
    for provider in configured_providers:
        try:
            response = http_requests.post(
                provider['url'],
                headers={
                    'Authorization': f"Bearer {provider['api_key']}",
                    'Content-Type': 'application/json'
                },
                json={
                    'model': provider['model'],
                    'messages': messages,
                    'temperature': 0.3,
                    'max_tokens': 1000
                },
                timeout=30
            )

            if response.ok:
                result = response.json()
                summary = result['choices'][0]['message']['content']
                return provider['name'], summary, None

            try:
                details = response.json()
            except ValueError:
                details = response.text

            errors.append(f"{provider['name']}: {response.status_code} {details}")
        except http_requests.exceptions.Timeout:
            errors.append(f"{provider['name']}: request timed out")
        except Exception as exc:
            errors.append(f"{provider['name']}: {str(exc)}")

    return None, None, ' ; '.join(errors)


@patient_bp.route('/share-record', methods=['POST'])
@token_required
@role_required('patient')
def share_record(current_user):
    """
    Log a record sharing event. Only metadata is stored.
    The actual encrypted record is transferred client-side.
    Returns the patient's emergency profile to be shared along with the record.
    """
    data = request.get_json()

    required = ['doctor_id', 'purpose', 'record_id']
    for field in required:
        if field not in data or not data[field]:
            return jsonify({'error': f'{field} is required'}), 400

    categories = data.get('categories_shared', ['full_record'])

    db = current_app.db
    log_access(
        db,
        doctor_id=data['doctor_id'],
        patient_id=current_user['user_id'],
        purpose=data['purpose'],
        categories_shared=categories,
        record_id=data['record_id']
    )

    # Fetch the patient's emergency profile to include with the shared record
    emergency_profile = get_emergency_profile(db, current_user['user_id'])

    return jsonify({
        'message': 'Record shared successfully. Access logged.',
        'emergency_profile': emergency_profile
    }), 200


@patient_bp.route('/audit-logs', methods=['GET'])
@token_required
@role_required('patient')
def get_audit_logs(current_user):
    """Get sharing audit logs for the current patient."""
    db = current_app.db
    logs = get_patient_audit_logs(db, current_user['user_id'])

    log_list = []
    for log in logs:
        # Look up doctor name
        from models.user import find_user_by_id
        doctor = find_user_by_id(db, log['doctor_id'])
        doctor_name = doctor['name'] if doctor else 'Unknown'

        log_list.append({
            'id': str(log['_id']),
            'doctor_id': log['doctor_id'],
            'doctor_name': doctor_name,
            'record_id': log.get('record_id', ''),
            'purpose': log['purpose'],
            'categories_shared': log['categories_shared'],
            'timestamp': log['timestamp'].isoformat()
        })

    return jsonify({'logs': log_list}), 200


@patient_bp.route('/ai-summary', methods=['POST'])
@token_required
def ai_summary(current_user):
    """
    Proxy endpoint for Grok AI summarization.
    Receives record data, forwards to Grok API, returns summary.
    Data passes through transiently — NEVER stored.
    """
    data = request.get_json()

    if not data or 'record_data' not in data:
        return jsonify({'error': 'Record data is required'}), 400

    record = data['record_data']
    messages = _build_ai_messages(record)

    try:
        provider, summary, error = _call_ai_provider(messages)
        if summary:
            return jsonify({'summary': summary, 'provider': provider}), 200

        if error and 'No AI provider is configured' in error:
            return jsonify({
                'error': error
            }), 503

        return jsonify({
            'error': 'AI provider request failed.',
            'details': error
        }), 502
    except Exception as e:
        return jsonify({'error': f'AI service error: {str(e)}'}), 500


@patient_bp.route('/emergency-profile', methods=['GET'])
@token_required
def get_emergency_profile_route(current_user):
    """Get the current user's emergency profile."""
    db = current_app.db
    profile = get_emergency_profile(db, current_user['user_id'])

    if not profile:
        return jsonify({'error': 'Emergency profile not found'}), 404

    return jsonify({'profile': profile}), 200


@patient_bp.route('/emergency-profile', methods=['PUT'])
@token_required
def update_emergency_profile_route(current_user):
    """Update the current user's emergency profile."""
    data = request.get_json()

    if not data:
        return jsonify({'error': 'Profile data is required'}), 400

    db = current_app.db
    profile = update_emergency_profile(db, current_user['user_id'], data)

    return jsonify({'profile': profile, 'message': 'Emergency profile updated'}), 200


@patient_bp.route('/emergency-profile/<user_id>', methods=['GET'])
@token_required
@role_required('doctor')
def get_patient_emergency_profile(current_user, user_id):
    """Get a patient's emergency profile (doctors only)."""
    db = current_app.db
    profile = get_emergency_profile(db, user_id)

    if not profile:
        return jsonify({'error': 'Emergency profile not found'}), 404

    return jsonify({'profile': profile}), 200


@patient_bp.route('/appointments/token', methods=['POST'])
@token_required
@role_required('patient')
def create_appointment_token_route(current_user):
    """Create a doctor-specific appointment token."""
    data = request.get_json() or {}
    doctor_id = str(data.get('doctor_id', '')).strip()

    if not doctor_id:
        return jsonify({'error': 'doctor_id is required'}), 400

    db = current_app.db
    doctor = _find_doctor_or_404(db, doctor_id)
    if not doctor:
        return jsonify({'error': 'Doctor not found'}), 404

    existing = get_existing_active_appointment(db, current_user['user_id'], doctor_id)
    if existing:
        queue = get_active_doctor_queue(db, doctor_id)
        return jsonify({
            'error': 'You already have an active token for this doctor',
            'appointment': serialize_appointment(existing, queue)
        }), 409

    patient_name = data.get('patient_name', '').strip() or current_user['name']
    reason = data.get('reason', '').strip()
    patient_lat = data.get('lat')
    patient_lng = data.get('lng')

    appointment = create_appointment_token(
        db,
        patient_id=current_user['user_id'],
        patient_name=patient_name,
        doctor=doctor,
        reason=reason,
        patient_lat=patient_lat,
        patient_lng=patient_lng
    )
    queue = get_active_doctor_queue(db, doctor_id)

    return jsonify({
        'message': 'Token generated successfully',
        'appointment': serialize_appointment(appointment, queue),
        'doctor': {
            'id': str(doctor['_id']),
            'name': doctor['name'],
            'clinic_address': doctor.get('clinic_address', '')
        }
    }), 201


@patient_bp.route('/appointments/queue', methods=['GET'])
@token_required
@role_required('patient')
def get_doctor_queue_route(current_user):
    """Get the active queue for a selected doctor."""
    doctor_id = request.args.get('doctor_id', '').strip()
    if not doctor_id:
        return jsonify({'error': 'doctor_id is required'}), 400

    db = current_app.db
    doctor = _find_doctor_or_404(db, doctor_id)
    if not doctor:
        return jsonify({'error': 'Doctor not found'}), 404

    queue = get_active_doctor_queue(db, doctor_id)
    serialized = [serialize_appointment(item, queue) for item in queue]
    waiting_count = len([item for item in serialized if item['status'] == 'waiting'])

    return jsonify({
        'doctor': {
            'id': str(doctor['_id']),
            'name': doctor['name'],
            'clinic_address': doctor.get('clinic_address', '')
        },
        'queue': serialized,
        'waiting_count': waiting_count
    }), 200


@patient_bp.route('/appointments/token/<int:token_number>', methods=['GET'])
@token_required
@role_required('patient')
def get_appointment_token_route(current_user, token_number):
    """Get a tracked token for a selected doctor."""
    doctor_id = request.args.get('doctor_id', '').strip()
    if not doctor_id:
        return jsonify({'error': 'doctor_id is required'}), 400

    db = current_app.db
    doctor = _find_doctor_or_404(db, doctor_id)
    if not doctor:
        return jsonify({'error': 'Doctor not found'}), 404

    appointment = get_appointment_by_token(db, doctor_id, token_number)
    if not appointment:
        return jsonify({'error': 'Token not found for this doctor'}), 404

    queue = get_active_doctor_queue(db, doctor_id)
    return jsonify({
        'doctor': {
            'id': str(doctor['_id']),
            'name': doctor['name'],
            'clinic_address': doctor.get('clinic_address', '')
        },
        'appointment': serialize_appointment(appointment, queue)
    }), 200
