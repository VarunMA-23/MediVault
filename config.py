import os
from dotenv import load_dotenv

load_dotenv()


def _normalize_ai_config():
    grok_api_key = os.getenv('GROK_API_KEY', '')
    groq_api_key = os.getenv('GROQ_API_KEY', '')

    # Allow a Groq key to work even if it was pasted into GROK_API_KEY by mistake.
    if grok_api_key.startswith('gsk_') and not groq_api_key:
        groq_api_key = grok_api_key
        grok_api_key = ''

    return grok_api_key, groq_api_key


_GROK_API_KEY, _GROQ_API_KEY = _normalize_ai_config()


class Config:
    MONGO_URI = os.getenv('MONGO_URI', 'mongodb://localhost:27017')
    DB_NAME = os.getenv('DB_NAME', 'medivault')
    JWT_SECRET = os.getenv('JWT_SECRET', 'medivault-default-secret')
    JWT_EXPIRATION_HOURS = 24
    GROK_API_KEY = _GROK_API_KEY
    GROK_API_URL = 'https://api.x.ai/v1/chat/completions'
    GROK_MODEL = 'grok-3-mini'
    GROQ_API_KEY = _GROQ_API_KEY
    GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions'
    GROQ_MODEL = os.getenv('GROQ_MODEL', 'llama-3.1-8b-instant')
