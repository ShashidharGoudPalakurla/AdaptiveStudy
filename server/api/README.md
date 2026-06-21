AdaptiveStudy Python API (FastAPI)

Quickstart (development):

1. Create a virtualenv and install dependencies:

   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt

2. Copy `.env.example` to `.env` and set `GROQ_API_KEY` and optionally `FIREBASE_SERVICE_ACCOUNT`.

3. Run the server:

   uvicorn main:app --reload --host 0.0.0.0 --port 8001

API endpoints:
- POST /generate/diagnostic-questions
- POST /generate/lesson-plan
- POST /generate/topic-questions
- POST /generate/prep-reply
- POST /generate/grand-test
- GET  /history/{uid}
- GET  /health

Notes:
- This is a development MVP. It uses SQLite by default. For production, set `DATABASE_URL` to a Postgres instance and update schema/migrations.
- The server expects the Groq API key in `GROQ_API_KEY` environment variable.
