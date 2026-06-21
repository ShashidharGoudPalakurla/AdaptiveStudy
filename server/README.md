AdaptiveStudy — minimal dev backend

This minimal Express server provides two endpoints used by the login page during development:

- `POST /api/auth/sync` — accepts a payload from the client and upserts a simple user/session record.
- `GET /api/users/:uid/progress` — returns stored session data for the user.

It supports optional Firebase token verification when you provide a service account JSON and install `firebase-admin`.

Quick start (dev):

1. Install dependencies

```bash
cd server
npm install
```

2. Run the server

```bash
npm start
# or for auto-reload
npm run dev
```

3. In `login-page/index.html` set `window.__ADAPTIVE_STUDY_API_BASE__` to `http://localhost:8001` (already done by `firebase-config.js`).

Dev token verification:

- To enable real Firebase ID token verification, place your Firebase service account JSON at `server/service-account.json` or set `FIREBASE_SERVICE_ACCOUNT` env var to the path, then install `firebase-admin`:

```bash
npm install firebase-admin
```

When available the server will verify incoming `Authorization: Bearer <idToken>` headers. Otherwise it will accept a dev header `X-Dev-Uid: <uid>` for testing.

Persistence:

- This dev server stores user/session data in `server/data/users.json`. Replace with Postgres in production.
