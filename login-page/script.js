import {
  firebaseConfigured,
  firebaseAuth,
  getFirebaseSetupMessage,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  sendResetEmail
} from './firebase.js';
import { loadUserProgress, syncAuthenticatedUser } from './auth-sync.js';

const tabs = document.querySelectorAll('.tab');
const visibleForSignup = document.querySelectorAll('[data-visible-for="signup"]');
const submitBtn = document.getElementById('submitBtn');
const authForm = document.getElementById('authForm');
const togglePassword = document.getElementById('togglePassword');
const passwordInput = document.querySelector('input[name="password"]');
const googleBtn = document.getElementById('googleBtn');
const authStatus = document.getElementById('authStatus');
const forgotPasswordLink = document.querySelector('.link');

let mode = 'signin';

function setStatus(message, state = '') {
  if (!authStatus) return;
  authStatus.textContent = message;
  authStatus.dataset.state = state;
}

function updateMode(nextMode) {
  mode = nextMode;
  tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.mode === nextMode));
  visibleForSignup.forEach((field) => {
    field.style.display = nextMode === 'signup' ? 'grid' : 'none';
  });
  submitBtn.textContent = nextMode === 'signup' ? 'Create account' : 'Continue with Email';
}

async function connectAndSync(user, authMode, profile = {}) {
  setStatus('Firebase sign-in complete. Syncing progress...', 'warn');
  // Get a short-lived Firebase ID token and pass it to the backend for verification
  let idToken;
  try {
    idToken = await user.getIdToken();
  } catch (e) {
    console.warn('Could not obtain ID token', e);
  }

  const synced = await syncAuthenticatedUser({ user, mode: authMode, profile, idToken });

  try {
    localStorage.setItem('adaptiveStudySession', JSON.stringify({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      authMode,
      idToken,
      profile,
      lastLogin: new Date().toISOString()
    }));
  } catch (storageError) {
    console.warn('Could not persist local auth session', storageError);
  }

  if (synced?.ok) {
    const progress = await loadUserProgress(user.uid, idToken);
    if (progress?.ok) {
      setStatus('Signed in. Your progress has been restored from PostgreSQL.', 'ready');
    } else {
      setStatus('Signed in. Auth is working, but progress sync needs the backend endpoint.', 'warn');
    }
    window.setTimeout(() => {
      window.location.href = '/main-app/';
    }, 700);
    return;
  }

  if (synced?.skipped) {
    setStatus('Signed in. Backend sync is not connected yet, but Firebase auth is ready.', 'warn');
    window.setTimeout(() => {
      window.location.href = '/main-app/';
    }, 700);
    return;
  }

  setStatus('Signed in. Progress sync returned an error. Check the backend route.', 'error');
  window.setTimeout(() => {
    window.location.href = '/main-app/';
  }, 700);
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => updateMode(tab.dataset.mode));
});

togglePassword?.addEventListener('click', () => {
  if (!passwordInput) return;
  const isHidden = passwordInput.type === 'password';
  passwordInput.type = isHidden ? 'text' : 'password';
  togglePassword.textContent = isHidden ? 'Hide' : 'Show';
});

authForm?.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!firebaseConfigured) {
    setStatus(getFirebaseSetupMessage(), 'error');
    return;
  }

  const formData = new FormData(authForm);
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const profile = {
    name: String(formData.get('name') || '').trim(),
    goal: String(formData.get('goal') || '').trim(),
    keepSignedIn: Boolean(formData.get('keepSignedIn'))
  };

  try {
    setStatus(mode === 'signup' ? 'Creating account...' : 'Signing in...', 'warn');
    const result = mode === 'signup'
      ? await signUpWithEmail(email, password)
      : await signInWithEmail(email, password);

    await connectAndSync(result.user, mode, profile);
  } catch (error) {
    setStatus(error?.message || 'Authentication failed. Check your Firebase settings.', 'error');
  }
});

googleBtn?.addEventListener('click', async () => {
  if (!firebaseConfigured) {
    setStatus(getFirebaseSetupMessage(), 'error');
    return;
  }

  try {
    setStatus('Opening Google sign-in...', 'warn');
    const result = await signInWithGoogle();
    await connectAndSync(result.user, 'google');
  } catch (error) {
    setStatus(error?.message || 'Google sign-in failed.', 'error');
  }
});

forgotPasswordLink?.addEventListener('click', async (event) => {
  event.preventDefault();
  const email = window.prompt('Enter your email to receive a password reset link');
  if (!email) return;

  try {
    await sendResetEmail(email.trim());
    setStatus('Password reset email sent.', 'ready');
  } catch (error) {
    setStatus(error?.message || 'Could not send reset email.', 'error');
  }
});

updateMode('signin');
setStatus(firebaseConfigured ? 'Firebase is ready. Sign in with Google or email.' : getFirebaseSetupMessage(), firebaseConfigured ? 'ready' : 'warn');
console.log('AdaptiveStudy login page loaded');
