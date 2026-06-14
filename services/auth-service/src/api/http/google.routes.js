/* ============================================================================
   /auth/google/*, /auth/dev-login, /auth/me, /auth/logout, /auth/status,
   /auth/config — handler bodies moved VERBATIM from legacy/monolith/server.js
   (~lines 1413–1640). Route paths, response shapes and status codes are
   unchanged. The only differences: helpers now come from the auth-sdk /
   domain modules, persistence goes through the repository facade, and a
   non-blocking UserRegistered event is enqueued after a successful upsert.
   ============================================================================ */
import crypto from 'crypto';
import { logger } from '@career-autopilot/logger';
import { authLimiter, currentUser, setUserCookie, clearUserCookie } from '@career-autopilot/auth-sdk';
import { makeEvent } from '@career-autopilot/contracts';
import { safeEnqueue } from '@career-autopilot/event-bus';
import * as users from '../../infrastructure/repositories/userRepository.js';
import { googleProvider, googleEnabled, allowDevLogin, randomState, buildReturn } from '../../domain/providers.js';

export function registerGoogleAuthRoutes(app, { outbox = null } = {}) {
  app.get('/auth/google/start', (req, res) => {
    if (!googleEnabled()) return res.redirect(buildReturn(req.query.returnTo || '/', { login: 'unavailable' }));
    const state = randomState();
    req.session.googleAuth = { state, returnTo: req.query.returnTo || process.env.FRONTEND_ORIGIN || '/' };
    const url = new URL(googleProvider.authUrl);
    url.searchParams.set('client_id', googleProvider.clientId);
    url.searchParams.set('redirect_uri', googleProvider.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', googleProvider.scope);
    url.searchParams.set('state', state);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('prompt', 'select_account');
    req.session.save(() => res.redirect(url.toString()));
  });

  app.get('/auth/google/callback', async (req, res) => {
    const saved = req.session.googleAuth || {};
    const returnTo = saved.returnTo || '/';
    try {
      if (!googleEnabled()) return res.redirect(buildReturn(returnTo, { login: 'unavailable' }));
      if (req.query.error) return res.redirect(buildReturn(returnTo, { login: 'error' }));
      if (!req.query.code) return res.redirect(buildReturn(returnTo, { login: 'error' }));
      if (!saved.state || saved.state !== req.query.state) return res.redirect(buildReturn(returnTo, { login: 'error' }));

      const tokenRes = await fetch(googleProvider.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: req.query.code,
          redirect_uri: googleProvider.redirectUri,
          client_id: googleProvider.clientId,
          client_secret: googleProvider.clientSecret
        }).toString()
      });
      const token = await tokenRes.json();
      if (!tokenRes.ok || !token.access_token) throw new Error('token_exchange_failed');

      const meRes = await fetch(googleProvider.meUrl, { headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' } });
      const profile = meRes.ok ? await meRes.json() : {};
      const googleId = profile.sub || profile.id || null;
      let user = {
        id: googleId || ('g_' + crypto.randomBytes(6).toString('hex')),
        name: profile.name || [profile.given_name, profile.family_name].filter(Boolean).join(' ') || 'Google user',
        email: profile.email || null,
        picture: profile.picture || null,
        provider: 'google'
      };
      // Persist / refresh the user record (no-op if MONGODB_URI is not set).
      const stored = await users.upsertUser({ googleId, email: user.email, name: user.name, avatar: user.picture, provider: 'google' });
      if (stored) user = { ...user, ...stored, id: stored.id, picture: stored.picture || user.picture };
      req.session.user = user;
      setUserCookie(res, user);
      delete req.session.googleAuth;
      // Additive, non-blocking domain event — the login flow never depends on it.
      try {
        safeEnqueue(outbox, makeEvent('UserRegistered', { userId: String(user.id), email: user.email || undefined, provider: 'google', name: user.name || null }), logger);
      } catch { /* event plumbing must never break login */ }
      req.session.save(() => res.redirect(buildReturn(returnTo, { login: 'success' })));
    } catch (err) {
      res.redirect(buildReturn(returnTo, { login: 'error' }));
    }
  });

  /* Optional local/demo sign-in (guarded). */
  app.post('/auth/dev-login', authLimiter, async (req, res) => {
    if (!allowDevLogin()) return res.status(403).json({ error: 'dev_login_disabled', message: 'Demo sign-in is disabled. Configure Google OAuth.' });
    const name = String((req.body && req.body.name) || 'Demo User').trim().slice(0, 60) || 'Demo User';
    const email = String((req.body && req.body.email) || 'demo@careerautopilot.local').trim().slice(0, 120);
    let user = { id: 'dev_' + crypto.createHash('sha1').update(email).digest('hex').slice(0, 12), name, email, picture: null, provider: 'dev' };
    const stored = await users.upsertUser({ googleId: user.id, email, name, avatar: null, provider: 'dev' });
    if (stored) user = { ...user, ...stored, id: stored.id };
    req.session.user = user;
    setUserCookie(res, user);
    req.session.save(() => res.json({ ok: true, user }));
  });

  /* Who am I + which sign-in methods this server offers. Must never 500. */
  app.get('/auth/me', async (req, res) => {
    try {
      let u = currentUser(req);
      if (u && users.dbEnabled()) {
        try {
          const fresh = await users.getUser({ id: u.id, googleId: u.id, email: u.email });
          if (fresh) u = { ...u, ...fresh, picture: fresh.picture || u.picture };
        } catch { /* never block /auth/me on a DB issue */ }
      }
      res.json({
        authenticated: !!u,
        user: u || null,
        providers: { google: { enabled: googleEnabled() }, dev: { enabled: allowDevLogin() } },
      });
    } catch (e) {
      logger.error('/auth/me failed unexpectedly', { message: e.message });
      res.status(200).json({
        authenticated: false,
        user: null,
        providers: { google: { enabled: googleEnabled() }, dev: { enabled: allowDevLogin() } },
      });
    }
  });

  /* Sign out of the user session (separate from connector /auth/:provider/logout). */
  app.post('/auth/logout', (req, res) => {
    clearUserCookie(res);
    if (req.session) {
      req.session.user = null;
      if (typeof req.session.destroy === 'function') return req.session.destroy(() => res.json({ ok: true }));
    }
    res.json({ ok: true });
  });
}
