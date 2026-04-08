"""
MediVault — Patient-Owned Medical Intelligence System (POMIS)
Flask Application Entry Point
"""

from flask import Flask, render_template, jsonify
from flask_cors import CORS
from config import Config
from pymongo import MongoClient

# Import Blueprints
from routes.auth import auth_bp
from routes.doctor import doctor_bp
from routes.patient import patient_bp


def create_app():
    app = Flask(__name__)

    # Load config
    app.config.from_object(Config)
    app.config['JWT_SECRET'] = Config.JWT_SECRET
    app.config['JWT_EXPIRATION_HOURS'] = Config.JWT_EXPIRATION_HOURS
    app.config['GROK_API_KEY'] = Config.GROK_API_KEY
    app.config['GROK_API_URL'] = Config.GROK_API_URL
    app.config['GROK_MODEL'] = Config.GROK_MODEL
    app.config['GROQ_API_KEY'] = Config.GROQ_API_KEY
    app.config['GROQ_API_URL'] = Config.GROQ_API_URL
    app.config['GROQ_MODEL'] = Config.GROQ_MODEL

    # CORS
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # MongoDB connection
    client = MongoClient(Config.MONGO_URI)
    db = client[Config.DB_NAME]
    app.db = db

    # Ensure indexes
    db.users.create_index('email', unique=True)
    db.access_logs.create_index('patient_id')
    db.appointments.create_index([('doctor_id', 1), ('token_number', 1)], unique=True)
    db.appointments.create_index([('doctor_id', 1), ('status', 1)])

    # Register Blueprints
    app.register_blueprint(auth_bp, url_prefix='/api')
    app.register_blueprint(doctor_bp, url_prefix='/api')
    app.register_blueprint(patient_bp, url_prefix='/api')

    # ─── Page Routes ────────────────────────────────────
    @app.route('/')
    def index():
        return render_template('index.html')

    @app.route('/login')
    def login_page():
        return render_template('login.html')

    @app.route('/register')
    def register_page():
        return render_template('register.html')

    @app.route('/patient/dashboard')
    def patient_dashboard():
        return render_template('patient_dashboard.html')

    @app.route('/patient/book-appointment')
    def book_appointment():
        return render_template('book_appointment.html')

    @app.route('/doctor/dashboard')
    def doctor_dashboard():
        return render_template('doctor_dashboard.html')

    @app.route('/patient/record')
    def record_view():
        return render_template('record_view.html')

    @app.route('/patient/checkups')
    def medical_checkups():
        return render_template('medical_checkups.html')

    @app.route('/emergency-profile')
    def emergency_profile():
        return render_template('emergency_profile.html')

    # ─── Health Check ───────────────────────────────────
    @app.route('/api/health')
    def health():
        return jsonify({'status': 'ok', 'service': 'MediVault POMIS'}), 200

    return app


app = create_app()

if __name__ == '__main__':
    print("\nMediVault - Patient-Owned Medical Intelligence System")
    print("Server running at http://localhost:5000\n")
    app.run(debug=True, port=5000)
