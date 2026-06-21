const API_BASE = window.__ADAPTIVE_STUDY_API_BASE__ ?? '';

function buildEndpoint(path) {
  if (!API_BASE) return path;
  return `${API_BASE.replace(/\/$/, '')}${path}`;
}

export async function syncAuthenticatedUser({ user, mode, profile = {}, idToken }) {
  const payload = {
    firebaseUid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    authMode: mode,
    profile,
    session: {
      currentState: 'onboarding',
      skillsLearned: [],
      logs: []
    }
  };

  const headers = {
    'Content-Type': 'application/json'
  };

  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }

  try {
    const response = await fetch(buildEndpoint('/api/auth/sync'), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      return { ok: false, skipped: false, status: response.status };
    }

    return { ok: true, skipped: false, data: await response.json().catch(() => ({})) };
  } catch (error) {
    return { ok: false, skipped: true, error };
  }
}

export async function loadUserProgress(firebaseUid, idToken) {
  if (!API_BASE) {
    return { skipped: true };
  }

  const headers = {};
  if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

  try {
    const response = await fetch(buildEndpoint(`/api/users/${encodeURIComponent(firebaseUid)}/progress`), { headers });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    return { ok: true, data: await response.json() };
  } catch (error) {
    return { ok: false, error };
  }
}
