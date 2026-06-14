/* ============================================================================
   Identity helpers — extracted VERBATIM from legacy/monolith/server.js
   (lines ~1210–1400). Behavior must remain byte-compatible with the monolith:
   - `ca_user` is an HMAC-signed, httpOnly cookie carrying display identity
     (never tokens), signed with SESSION_SECRET. It survives serverless cold
     starts and lets EVERY service authenticate the user even when the
     express-session store is not shared (dev without MongoDB).
   - `currentUser` prefers the session, falls back to the signed cookie, and
     hydrates the session from the cookie — exactly like the monolith.
   ============================================================================ */
import crypto from 'crypto';
import * as config from '@career-autopilot/config';
import { db, access } from '@career-autopilot/legacy-compat';

const COOKIE_SAMESITE = config.COOKIE_SAMESITE;
const COOKIE_SECURE = config.COOKIE_SECURE;
const COOKIE_SECRET = process.env.SESSION_SECRET || 'career-autopilot-dev-secret';

export function signValue(obj) {
  const data = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const sig = crypto.createHmac('sha256', COOKIE_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyValue(value) {
  if (typeof value !== 'string' || !value.includes('.')) return null;
  const [data, sig] = value.split('.');
  const expected = crypto.createHmac('sha256', COOKIE_SECRET).update(data).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const obj = JSON.parse(Buffer.from(data, 'base64url').toString());
    if (obj.exp && Date.now() > obj.exp) return null;
    return obj;
  } catch { return null; }
}

export function readRawCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(/;\s*/)) {
    if (part.startsWith(name + '=')) return decodeURIComponent(part.slice(name.length + 1));
  }
  return '';
}

export function setUserCookie(res, user) {
  res.cookie('ca_user', signValue({
    uid: user.id, name: user.name, email: user.email,
    picture: user.picture, provider: user.provider,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30
  }), { httpOnly: true, sameSite: COOKIE_SAMESITE, secure: COOKIE_SECURE, maxAge: 1000 * 60 * 60 * 24 * 30 });
}

export function clearUserCookie(res) {
  res.clearCookie('ca_user', { httpOnly: true, sameSite: COOKIE_SAMESITE, secure: COOKIE_SECURE });
}

export function currentUser(req) {
  if (req.session && req.session.user) return req.session.user;
  const ck = verifyValue(readRawCookie(req, 'ca_user'));
  if (ck && ck.uid) {
    const u = { id: ck.uid, name: ck.name || null, email: ck.email || null, picture: ck.picture || null, provider: ck.provider || 'google' };
    if (req.session) req.session.user = u;   // hydrate session from cookie
    return u;
  }
  return null;
}

export function requireAuth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'auth_required', message: 'Please sign in to continue.' });
  req.user = u;
  next();
}

/* Admin-only guard. MUST run after requireAuth. Admin authority is resolved
   entirely server-side: the ADMIN_EMAILS allowlist, or a persisted
   User.role === 'admin'. The client role/plan is NEVER trusted here. */
export async function requireAdmin(req, res, next) {
  const u = req.user || currentUser(req);
  if (!u) return res.status(401).json({ error: 'auth_required', message: 'Please sign in to continue.' });
  req.user = u;
  let dbRole = null;
  if (!access.isAdminEmail(u.email) && db.dbEnabled()) {
    try {
      const fresh = await db.getUser({ id: u.id, googleId: u.id, email: u.email });
      dbRole = fresh?.role || null;
    } catch { /* fall through to allowlist-only decision */ }
  }
  if (!access.resolveIsAdmin({ email: u.email, dbRole })) {
    return res.status(403).json({ error: 'forbidden', message: 'Admin access required.' });
  }
  req.isAdmin = true;
  next();
}

/* HTTP status for a persistence (DB write) result — monolith semantics. */
export function persistenceStatus(result) {
  if (db.dbEnabled()) return result && result.ok ? 200 : 500;
  return config.IS_PROD ? 503 : 200;
}
