/* Ninthism · sends the reminders that are due, then moves each one to its next time.
   Runs on a GitHub Actions schedule. No dependencies: Node 20 fetch + crypto.
   Needs one secret: FCM_SA_JSON = the Firebase service account key (JSON). */
import crypto from 'node:crypto';

const SA_RAW = process.env.FCM_SA_JSON || '';
if (!SA_RAW.trim()) { console.log('Firebase is not configured yet (no FCM_SA_JSON secret). Nothing to send.'); process.exit(0); }

let sa;
try { sa = JSON.parse(SA_RAW); } catch (e) { console.error('FCM_SA_JSON is not valid JSON'); process.exit(1); }
const PROJECT = process.env.GCP_PROJECT || sa.project_id;
if (!PROJECT) { console.error('No project id'); process.exit(1); }

const APP_URL = process.env.APP_URL || 'https://saraoraalex-debug.github.io/ninthism/';
const STALE_MS = 7 * 24 * 60 * 60 * 1000;

const b64u = (v) => Buffer.from(v).toString('base64url');

async function accessToken() {
  const iat = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp: iat + 3600
  }));
  const input = `${header}.${claim}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(input), sa.private_key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${input}.${sig}` })
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error('token: ' + JSON.stringify(body).slice(0, 300));
  return body.access_token;
}

const fsBase = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

async function dueReminders(token, now) {
  const res = await fetch(`${fsBase}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'reminders' }],
        where: { fieldFilter: { field: { fieldPath: 'dueAt' }, op: 'LESS_THAN_OR_EQUAL', value: { integerValue: String(now) } } },
        limit: 200
      }
    })
  });
  const rows = await res.json();
  if (!res.ok) throw new Error('query: ' + JSON.stringify(rows).slice(0, 300));
  return rows.filter((r) => r.document).map((r) => r.document);
}

async function userTokens(token, uid) {
  const res = await fetch(`${fsBase}/users/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return [];
  const doc = await res.json();
  const vals = doc?.fields?.tokens?.arrayValue?.values || [];
  return vals.map((v) => v?.mapValue?.fields?.t?.stringValue).filter(Boolean);
}

async function patch(token, id, fields) {
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const body = { fields: {} };
  for (const [k, v] of Object.entries(fields)) {
    body.fields[k] = typeof v === 'boolean' ? { booleanValue: v } : { integerValue: String(v) };
  }
  await fetch(`${fsBase}/reminders/${encodeURIComponent(id)}?${mask}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function nextDue(dueAt, repeat) {
  if (repeat === 'once') return 0;
  let next = dueAt + 24 * 60 * 60 * 1000;
  if (repeat === 'weekdays') {
    let d = new Date(next).getUTCDay();
    while (d === 0 || d === 6) { next += 24 * 60 * 60 * 1000; d = new Date(next).getUTCDay(); }
  }
  return next;
}

async function sendOne(token, deviceToken, doc) {
  const f = doc.fields || {};
  const body = f.text?.stringValue || 'A moment for yourself';
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: deviceToken,
        notification: { title: 'Ninthism', body },
        data: { reminderId: doc.name.split('/').pop(), url: APP_URL },
        webpush: { fcmOptions: { link: APP_URL } }
      }
    })
  });
  const out = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body: out };
}

const now = Date.now();
const token = await accessToken();
const docs = await dueReminders(token, now);
let sent = 0, skipped = 0, failed = 0;

for (const doc of docs) {
  const f = doc.fields || {};
  const id = doc.name.split('/').pop();
  const enabled = f.enabled?.booleanValue !== false;
  const dueAt = Number(f.dueAt?.integerValue || 0);
  const sentFor = Number(f.sentFor?.integerValue || 0);
  const uid = f.uid?.stringValue || '';
  const repeat = f.repeat?.stringValue || 'daily';

  if (!enabled || !uid || !dueAt || sentFor >= dueAt) { skipped++; continue; }
  if (now - dueAt > STALE_MS) { await patch(token, id, { enabled: false }); skipped++; continue; }

  const tokens = await userTokens(token, uid);
  if (!tokens.length) { skipped++; continue; }

  let delivered = false;
  for (const t of tokens) {
    const r = await sendOne(token, t, doc);
    if (r.ok) { delivered = true; sent++; }
    else if (r.status === 404 || r.body?.error?.status === 'NOT_FOUND') { /* dead token, ignored */ }
    else { failed++; console.error('send failed', r.status, JSON.stringify(r.body).slice(0, 200)); }
  }

  if (delivered) {
    const nd = nextDue(dueAt, repeat);
    if (!nd) await patch(token, id, { enabled: false, sentFor: dueAt });
    else await patch(token, id, { dueAt: nd, sentFor: dueAt });
  }
}

console.log(JSON.stringify({ checked: docs.length, sent, skipped, failed }));
