/* ============================================================================
   /profile/* and /api/user/* — handler bodies moved VERBATIM from
   legacy/monolith/server.js (~lines 1644–1742). Paths, response shapes and
   status codes are unchanged.

   Auth note: in the monolith, /profile and /api/user sit behind the
   PROTECTED_PREFIXES requireAuth gate ('/profile' is in the list; /api/user
   routes carry requireAuth inline). Both behaviors are reproduced here.
   ============================================================================ */
import { requireAuth, currentUser, persistenceStatus } from '@career-autopilot/auth-sdk';
import { validateBody, userStatePatchSchema } from '@career-autopilot/validation';
import { makeEvent } from '@career-autopilot/contracts';
import { safeEnqueue } from '@career-autopilot/event-bus';
import { oauthEnabled } from '../../domain/connectors.js';
import {
  getProfile, validateLinkedInUrl, sanitizePreferences,
} from '../../domain/profile.js';
import * as repo from '../../infrastructure/repositories/userStateRepository.js';

export function registerProfileRoutes(app, { outbox = null } = {}) {
  /* '/profile' is a PROTECTED_PREFIX in the monolith — same gate here. */
  app.use('/profile', requireAuth);

  /* --- LinkedIn profile URL (paste, no OAuth) --- */
  app.get('/profile/linkedin', (req, res) => {
    res.json({ linkedin: getProfile(req).linkedin });
  });
  app.post('/profile/linkedin', (req, res) => {
    const v = validateLinkedInUrl(req.body && req.body.url);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const profile = getProfile(req);
    profile.linkedin = { url: v.url, addedAt: new Date().toISOString() };
    res.json({ ok: true, linkedin: profile.linkedin, status: 'LinkedIn Profile Added' });
  });
  app.delete('/profile/linkedin', (req, res) => {
    getProfile(req).linkedin = null;
    res.json({ ok: true });
  });

  /* --- Manual job preferences (used for search / matching) --- */
  app.get('/profile/preferences', (req, res) => {
    res.json({ preferences: getProfile(req).preferences });
  });
  app.post('/profile/preferences', (req, res) => {
    const { errors, prefs } = sanitizePreferences(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join(' '), errors });
    getProfile(req).preferences = prefs;
    res.json({ ok: true, preferences: prefs });
  });

  /* --- One call to hydrate the dashboard "Career Profile" card --- */
  app.get('/profile/career', (req, res) => {
    const profile = getProfile(req);
    res.json({
      linkedin: profile.linkedin || null,
      preferences: profile.preferences || null,
      oauth: {
        linkedin: { enabled: oauthEnabled('linkedin'), connected: !!req.session.tokens?.linkedin?.access_token },
        indeed: { enabled: oauthEnabled('indeed'), connected: !!req.session.tokens?.indeed?.access_token }
      }
    });
  });
  app.put('/profile/career', (req, res) => {
    const profile = getProfile(req);
    const body = req.body || {};
    if (body.linkedinUrl != null && body.linkedinUrl !== '') {
      const v = validateLinkedInUrl(body.linkedinUrl);
      if (!v.ok) return res.status(400).json({ error: v.error });
      profile.linkedin = { url: v.url, addedAt: new Date().toISOString() };
    }
    if (body.preferences) {
      const { errors, prefs } = sanitizePreferences(body.preferences);
      if (errors.length) return res.status(400).json({ error: errors.join(' '), errors });
      profile.preferences = prefs;
    }
    res.json({ ok: true, linkedin: profile.linkedin || null, preferences: profile.preferences || null });
  });

  /* ============================================================
     USER APP STATE — cross-device persistence. DB-backed when
     MONGODB_URI is configured; local-only clients still work.
     ============================================================ */
  app.get('/api/user/state', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const state = await repo.getUserState({ userId: u?.id, email: u?.email });
    res.json({ ok: true, state: state || { profile: {}, resume: {}, projects: [], tracker: {}, xpSnapshot: {}, creator: {} }, db: repo.dbEnabled() });
  });

  app.patch('/api/user/state', requireAuth, validateBody(userStatePatchSchema), async (req, res) => {
    const u = currentUser(req);
    const body = req.body || {};
    const allowed = {};
    for (const k of ['profile', 'resume', 'projects', 'tracker', 'xpSnapshot', 'creator']) {
      if (Object.prototype.hasOwnProperty.call(body, k)) allowed[k] = body[k];
    }
    const result = await repo.patchUserState({ userId: u?.id, email: u?.email, patch: allowed });
    res.status(persistenceStatus(result)).json({ ok: result.ok, db: repo.dbEnabled(), result });
  });

  app.get('/api/user/profile', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const state = await repo.getUserState({ userId: u?.id, email: u?.email });
    res.json({ ok: true, profile: state?.profile || {}, db: repo.dbEnabled() });
  });

  app.put('/api/user/profile', requireAuth, async (req, res) => {
    const u = currentUser(req);
    const profile = req.body?.profile || req.body || {};
    const result = await repo.patchUserState({ userId: u?.id, email: u?.email, patch: { profile } });
    if (result?.ok) {
      try {
        safeEnqueue(outbox, makeEvent('UserProfileUpdated', { userId: u?.id ? String(u.id) : undefined, email: u?.email || undefined, fields: ['profile'] }));
      } catch { /* event plumbing must never break the request */ }
    }
    res.status(persistenceStatus(result)).json({ ok: result.ok, profile, db: repo.dbEnabled(), result });
  });
}
