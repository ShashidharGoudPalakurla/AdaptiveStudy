# AdaptiveStudy

**AdaptiveStudy** is an AI-powered learning platform that personalizes study paths from a single subject and goal. Students sign in, take a diagnostic quiz, receive a generated lesson plan, work through topic quizzes with an AI prep coach, and finish with a comprehensive assessment—all backed by a FastAPI server and Firebase authentication.

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Learning Flow](#learning-flow)
- [API Reference](#api-reference)
- [Development Notes](#development-notes)
- [Security](#security)
- [Roadmap](#roadmap)

---

## Features

| Area | Capabilities |
|------|----------------|
| **Landing** | Animated marketing site with feature highlights, process walkthrough, and CTA to sign in |
| **Authentication** | Firebase Auth (Google sign-in) with backend user/session sync |
| **Adaptive learning** | Subject intake → diagnostic quiz → AI lesson plan → guided prep chat → per-topic quizzes → grand test |
| **AI generation** | Groq-powered question generation, lesson planning, prep replies, and assessments |
| **Persistence** | SQLite by default; PostgreSQL-ready via `DATABASE_URL` |
| **Session history** | Stored study sessions and progress per user |

---

## Architecture

```mermaid
flowchart LR
  subgraph client [Static Frontend]
    LP[landing-page]
    LG[login-page]
    MA[main-app]
  end

  subgraph auth [Auth]
    FB[(Firebase Auth)]
  end

  subgraph backend [Backend]
    API[FastAPI server/api]
    DB[(SQLite / PostgreSQL)]
  end

  subgraph ai [AI]
    GROQ[Groq API]
  end

  LP --> LG
  LG --> FB
  LG --> API
  MA --> API
  API --> DB
  API --> GROQ
```

**Request flow:** The browser serves static HTML/CSS/JS from the repository root. After login, the client calls the FastAPI backend on port `8001` for AI generation, auth sync, and progress storage. Firebase verifies identity; Groq powers content generation.

---

## Project Structure

```
AdaptiveStudy/
├── index.html              # Root redirect → landing page
├── landing-page/           # Marketing landing site
├── login-page/             # Firebase auth + session sync
├── main-app/               # Core learning experience
└── server/
    ├── server.js           # Optional minimal Express dev server
    └── api/
        ├── main.py         # FastAPI application (primary backend)
        ├── requirements.txt
        └── .env.example
```

Each frontend folder is self-contained (`index.html`, `styles.css`, `script.js`). See folder-level README files for component-specific details.

---

## Prerequisites

- **Python 3.10+** — FastAPI backend
- **Node.js 18+** (optional) — Express dev server only
- **Firebase project** — Authentication with Google provider enabled
- **Groq API key** — [console.groq.com](https://console.groq.com) for AI generation
- A static file server (Python `http.server`, VS Code Live Server, etc.)

---

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/K4U5H1K-max/AdaptiveStudy.git
cd AdaptiveStudy
```

### 2. Start the FastAPI backend

```bash
cd server/api
python -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env and set GROQ_API_KEY=your_key_here

uvicorn main:app --reload --host 0.0.0.0 --port 8001
```

Verify the API: [http://localhost:8001/health](http://localhost:8001/health)

### 3. Configure Firebase (login page)

Create `login-page/firebase-config.js` (this file is gitignored):

```javascript
window.__ADAPTIVE_STUDY_FIREBASE_CONFIG__ = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT.appspot.com',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID'
};

window.__ADAPTIVE_STUDY_API_BASE__ = 'http://localhost:8001';
```

Enable **Google** sign-in under Firebase Console → Authentication → Sign-in method.

### 4. Serve the frontend

From the **repository root**:

```bash
python -m http.server 8000
```

Open in your browser:

| URL | Description |
|-----|-------------|
| [http://localhost:8000/](http://localhost:8000/) | Landing page (via root redirect) |
| [http://localhost:8000/login-page/](http://localhost:8000/login-page/) | Sign in / sign up |
| [http://localhost:8000/main-app/](http://localhost:8000/main-app/) | Main learning app |

> Serve from the repo root so paths like `/login-page/` and `/main-app/` resolve correctly.

---

## Configuration

### Environment variables (`server/api/.env`)

| Variable | Required | Description |
|----------|----------|-------------|
| `GROQ_API_KEY` | Yes | Groq API key for AI generation |
| `GROQ_MODEL` | No | Model ID (default: `llama-3.1-8b-instant`) |
| `DATABASE_URL` | No | Default: `sqlite:///./server_api.db` |
| `FIREBASE_SERVICE_ACCOUNT` | No | Path to Firebase service account JSON for ID token verification |

### Browser globals (optional)

Set before loading app scripts if you need overrides:

```html
<script>
  window.__ADAPTIVE_STUDY_API_BASE__ = 'http://localhost:8001';
  window.__ADAPTIVE_STUDY_GROQ_API_KEY__ = 'your_key';  /* client-side fallback only */
  window.__ADAPTIVE_STUDY_GROQ_MODEL__ = 'llama-3.1-70b-versatile';
</script>
```

Production should route AI calls through the backend—do not expose API keys in the browser.

### Firebase Admin (recommended for production)

Place your service account JSON at `server/api/service-account.json` (or set `FIREBASE_SERVICE_ACCOUNT`) so the API can verify `Authorization: Bearer <idToken>` headers. Without it, development may use fallback UID headers.

### Optional Express dev server

A lightweight Node server exists for early auth/progress prototyping:

```bash
cd server
npm install
npm start   # listens on http://localhost:3000
```

The main app and login page target the **FastAPI** server on port **8001**. Use Express only if you are testing the legacy JSON file store in `server/data/users.json`.

---

## Learning Flow

The main app (`main-app/`) guides learners through these phases:

1. **Intake** — Enter subject, reason for studying, and optional notes
2. **Diagnostic** — 10-question adaptive quiz to gauge baseline knowledge
3. **Lesson plan** — AI-generated topics tailored to diagnostic results
4. **Prep coach** — 2–3 chat exchanges with an AI study coach
5. **Choice** — Continue prepping or move to topic quizzes
6. **Topic quizzes** — 5–6 questions per lesson topic; topics unlock sequentially
7. **Grand test** — 25-question final assessment across all topics
8. **Completion** — Summary, guidance, and next steps

Session state syncs to the backend when authenticated; a local `adaptiveStudySession` object in `localStorage` supports greeting and offline dev.

---

## API Reference

Base URL: `http://localhost:8001`

### Health

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Service health check |

### Auth & users

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/sync` | Upsert user profile and session from Firebase login |
| `GET` | `/api/users/{uid}/progress` | Current progress for a user |
| `GET` | `/api/users/{uid}/history` | Study history |
| `GET` | `/api/users/{uid}/sessions` | List study sessions |

### AI generation

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/generate/diagnostic-questions` | Diagnostic quiz questions |
| `POST` | `/api/generate/lesson-plan` | Personalized lesson plan |
| `POST` | `/api/generate/topic-quiz` | Questions for a lesson topic |
| `POST` | `/api/generate/prep-reply` | AI prep coach response |
| `POST` | `/api/generate/grand-quiz` | Final assessment questions |

### Sessions

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/sessions/{session_id}/topic-progress` | Save topic quiz progress |
| `POST` | `/api/sessions/{session_id}/complete` | Mark session complete |

Interactive docs (when the server is running): [http://localhost:8001/docs](http://localhost:8001/docs)

---

## Development Notes

- **CORS** is open (`*`) for local development; restrict origins before deploying.
- **SQLite** is used by default; set `DATABASE_URL` to a PostgreSQL connection string for production.
- The main app includes a **local fallback** prep coach when the Groq API is unavailable, so the UI remains testable without keys.
- Use the `X-Dev-Uid` header only in local development when Firebase Admin is not configured.

### Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Backend | FastAPI, Uvicorn, Pydantic |
| Auth | Firebase Authentication |
| AI | Groq (Llama models) |
| Database | SQLite (dev) / PostgreSQL (production-ready) |

---

## Security

- Never commit `.env`, `service-account.json`, or `login-page/firebase-config.js`—they are listed in `.gitignore`.
- Rotate any keys that were accidentally committed.
- Verify Firebase ID tokens on the server in production; avoid trusting client-supplied UIDs.
- Keep `GROQ_API_KEY` server-side only.

---

## Roadmap

- [ ] Production deployment (static hosting + API)
- [ ] PostgreSQL migrations and hardened schema
- [ ] Restricted CORS and environment-based config
- [ ] Enhanced analytics and spaced-repetition scheduling
- [ ] Expanded auth providers and profile management

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit your changes with a clear message
4. Open a pull request against `main`

---

## Related Documentation

- [`landing-page/README.md`](landing-page/README.md) — Landing page animations and layout
- [`login-page/README.md`](login-page/README.md) — Firebase setup and auth sync
- [`main-app/README.md`](main-app/README.md) — Learning flow and Groq client hook
- [`server/README.md`](server/README.md) — Express dev server
- [`server/api/README.md`](server/api/README.md) — FastAPI quickstart

---

**AdaptiveStudy** — Your AI-powered study companion.
