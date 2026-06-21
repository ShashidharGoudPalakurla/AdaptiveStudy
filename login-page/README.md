# AdaptiveStudy Login Page

This folder contains the first application screen for AdaptiveStudy: a login / sign up page with Firebase authentication and a backend sync hook for PostgreSQL-based user progress.

## Files

- `index.html` - auth UI
- `styles.css` - warm glassmorphism styling
- `script.js` - page behavior and Firebase auth wiring
- `firebase.js` - Firebase Web SDK bridge
- `auth-sync.js` - progress sync helper for the backend

## Firebase Setup

1. Create a Firebase project.
2. Enable Google sign-in in Authentication.
3. Replace the placeholder values in `firebase.js`.
4. Optionally define `window.__ADAPTIVE_STUDY_API_BASE__` in your app shell so the sync helper can reach your backend.

Example:

```html
<script>
  window.__ADAPTIVE_STUDY_FIREBASE_CONFIG__ = {
    apiKey: '...',
    authDomain: '...',
    projectId: '...',
    appId: '...',
    storageBucket: '...',
    messagingSenderId: '...'
  };
  window.__ADAPTIVE_STUDY_API_BASE__ = 'http://localhost:8001';
</script>
```

## Backend sync target

The auth helper sends user state to:

- `POST /api/auth/sync`
- `GET /api/users/:firebaseUid/progress`

Use these endpoints to persist user progress, skills learned, and logs in PostgreSQL.
