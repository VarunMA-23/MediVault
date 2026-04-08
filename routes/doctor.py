"""
Doctor routes for MediVault.
Handles QR code generation for encrypted medical records.
Doctor does NOT store any patient medical data.
"""

from flask import Blueprint, request, jsonify, current_app
from middleware.auth_middleware import token_required, role_required
import qrcode
import io
import base64
import json

doctor_bp = Blueprint('doctor', __name__)


@doctor_bp.route('/generate-qr', methods=['POST'])
@token_required
@role_required('doctor')
def generate_qr(current_user):
    """
    Generate a QR code containing encrypted medical record data.
    The encrypted payload is provided by the client (encrypted in browser).
    The server NEVER sees unencrypted medical data.
    """
    data = request.get_json()

    if not data or 'encrypted_payload' not in data:
        return jsonify({'error': 'Encrypted payload is required'}), 400

    encrypted_payload = data['encrypted_payload']

    # Build QR data envelope
    qr_data = json.dumps({
        'v': 1,  # version
        'type': 'medivault_record',
        'doctor_id': current_user['user_id'],
        'doctor_name': current_user['name'],
        'payload': encrypted_payload,
    })

    # Check size — QR codes can handle up to ~4296 alphanumeric chars
    if len(qr_data) > 4000:
        return jsonify({'error': 'Record too large for QR code. Please reduce content.'}), 400

    # Dynamic settings based on payload density
    data_size = data.get('data_size', len(qr_data))

    # Use lower error correction for large payloads — reduces module count ~15%
    # This makes dense QR codes significantly more scannable by phone cameras
    if data_size > 2000:
        error_correction = qrcode.constants.ERROR_CORRECT_L  # 7% recovery
        box_size = 16  # Larger modules for dense codes
    elif data_size > 1000:
        error_correction = qrcode.constants.ERROR_CORRECT_L
        box_size = 14
    else:
        error_correction = qrcode.constants.ERROR_CORRECT_M  # 15% recovery
        box_size = 12

    # Generate QR code image
    qr = qrcode.QRCode(
        version=None,
        error_correction=error_correction,
        box_size=box_size,
        border=4,
    )
    qr.add_data(qr_data)
    qr.make(fit=True)

    img = qr.make_image(fill_color='#000000', back_color='#ffffff')

    # Convert to base64
    buffer = io.BytesIO()
    img.save(buffer, format='PNG')
    buffer.seek(0)
    img_base64 = base64.b64encode(buffer.getvalue()).decode('utf-8')

    return jsonify({
        'message': 'QR code generated successfully',
        'qr_image': f'data:image/png;base64,{img_base64}',
        'data_size': len(qr_data),
        'qr_version': qr.version
    }), 200


@doctor_bp.route('/doctors', methods=['GET'])
@token_required
def get_doctors_list(current_user):
    """Get list of all registered doctors (for patient sharing UI)."""
    from models.user import get_doctors
    db = current_app.db
    doctors = get_doctors(db)

    doctor_list = []
    for doc in doctors:
        doctor_list.append({
            'id': str(doc['_id']),
            'name': doc['name'],
            'email': doc['email'],
            'clinic_address': doc.get('clinic_address', '')
        })

    return jsonify({'doctors': doctor_list}), 200
