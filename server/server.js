const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'users.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({}), 'utf8');

let admin;
let firebaseVerify = false;
try {
  admin = require('firebase-admin');
  const svcPath = process.env.FIREBASE_SERVICE_ACCOUNT || path.join(__dirname, 'service-account.json');
  if (fs.existsSync(svcPath)) {
    const svc = require(svcPath);
    admin.initializeApp({ credential: admin.credential.cert(svc) });
    firebaseVerify = true;
    console.log('Firebase Admin initialized for token verification.');
  }
} catch (e) {
  // firebase-admin optional in dev
}

const app = express();
app.use(cors());
app.use(express.json());

function readData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8') || '{}');
  } catch (e) {
    return {};
  }
}

function writeData(obj) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2), 'utf8');
}

async function verifyTokenIfPossible(req, res, next) {
  const auth = (req.headers.authorization || '').split(' ')[1];
  if (firebaseVerify && auth) {
    try {
      const decoded = await admin.auth().verifyIdToken(auth);
      req.firebaseUid = decoded.uid;
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid Firebase ID token' });
    }
  }

  // Dev fallback: allow X-Dev-Uid header or body firebaseUid when verification disabled
  req.firebaseUid = req.headers['x-dev-uid'] || req.body?.firebaseUid || req.params?.uid;
  return next();
}

app.post('/api/auth/sync', verifyTokenIfPossible, (req, res) => {
  const uid = req.firebaseUid;
  if (!uid) return res.status(400).json({ error: 'Missing uid (set X-Dev-Uid header in dev)' });

  const { email, displayName, profile, session } = req.body || {};
  const data = readData();
  data[uid] = data[uid] || {};
  data[uid].email = email || data[uid].email;
  data[uid].displayName = displayName || data[uid].displayName;
  data[uid].profile = profile || data[uid].profile || {};
  data[uid].session = session || data[uid].session || {};
  writeData(data);
  res.json({ ok: true, uid, saved: true, verified: !!(admin && firebaseVerify) });
});

app.get('/api/users/:uid/progress', verifyTokenIfPossible, (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ error: 'Missing uid' });
  const data = readData();
  const user = data[uid];
  if (!user) return res.status(404).json({ ok: false, error: 'No user' });
  res.json({ ok: true, data: user.session || null, verified: !!(admin && firebaseVerify) });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`AdaptiveStudy dev API listening on http://localhost:${port}`));
