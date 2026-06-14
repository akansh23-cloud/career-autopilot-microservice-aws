/* ============================================================================
   /auth/:provider/* connector OAuth (LinkedIn / Indeed), /auth/status and
   /auth/config — handler bodies moved VERBATIM from legacy/monolith/server.js
   (~lines 1525–1640). Route paths, response shapes and status codes are
   unchanged. Helpers come from the domain modules instead of file-level
   closures; behavior is identical.
   ============================================================================ */
import * as config from '@career-autopilot/config';
import {
  providers, oauthEnabled, requireProvider, randomState, buildReturn,
  googleEnabled, allowDevLogin,
} from '../../domain/providers.js';
import {
  oauthStatusCookieName, setOAuthStatusCookie, readOAuthStatusCookie,
} from '../../domain/statusCookie.js';

export function registerConnectorRoutes(app) {
  app.get('/auth/:provider/start', requireProvider, (req, res) => {
    const p = req.params.provider;
    const cfg = providers[p];
    const state = randomState();
    req.session.oauth = req.session.oauth || {};
    req.session.oauth[p] = { state, returnTo: req.query.returnTo || process.env.FRONTEND_ORIGIN || 'http://localhost:3000' };

    const url = new URL(cfg.authUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', cfg.clientId);
    url.searchParams.set('redirect_uri', cfg.redirectUri);
    url.searchParams.set('scope', cfg.scope);
    url.searchParams.set('state', state);
    req.session.save(() => res.redirect(url.toString()));
  });

  app.get('/auth/:provider/callback', requireProvider, async (req, res) => {
    const p = req.params.provider;
    const cfg = providers[p];
    const saved = req.session.oauth?.[p];
    const returnTo = saved?.returnTo || process.env.FRONTEND_ORIGIN || '/';

    if (!req.query.code) return res.redirect(buildReturn(returnTo, { oauth_return: p, error: 'missing_code' }));
    if (!saved || saved.state !== req.query.state) return res.redirect(buildReturn(returnTo, { oauth_return: p, error: 'bad_state' }));

    try {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(req.query.code),
        redirect_uri: cfg.redirectUri,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret
      });
      const tokenRes = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body
      });
      const token = await tokenRes.json();
      if (!tokenRes.ok) throw new Error(token.error_description || token.error || 'Token exchange failed');
      if (!token.access_token) throw new Error('No access token returned by provider');

      let profile = null;
      if (cfg.meUrl && token.access_token) {
        const meRes = await fetch(cfg.meUrl, { headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' } });
        if (meRes.ok) profile = await meRes.json();
      }

      req.session.tokens = req.session.tokens || {};
      req.session.tokens[p] = {
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        expires_at: token.expires_in ? Date.now() + token.expires_in * 1000 : null,
        scope: token.scope || cfg.scope,
        profile
      };
      // Stateless fallback so "connected" survives serverless / multi-instance hosting.
      const name = profile ? (profile.name || [profile.given_name, profile.family_name].filter(Boolean).join(' ') || null) : null;
      setOAuthStatusCookie(res, p, { connected: true, name, email: (profile && profile.email) || null, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 });
      req.session.save(() => res.redirect(buildReturn(returnTo, { oauth_return: p, connected: '1' })));
    } catch (err) {
      res.redirect(buildReturn(returnTo, { oauth_return: p, error: err.message || 'oauth_failed' }));
    }
  });

  app.get('/auth/status', (req, res) => {
    const tokens = req.session.tokens || {};
    const result = { providers: {} };
    for (const p of Object.keys(providers)) {
      const t = tokens[p];
      const ck = readOAuthStatusCookie(req, p);          // serverless-safe fallback
      const connected = !!t?.access_token || !!ck?.connected;
      const name = (t?.profile && (t.profile.name || [t.profile.given_name, t.profile.family_name].filter(Boolean).join(' '))) || ck?.name || null;
      const email = (t?.profile && t.profile.email) || ck?.email || null;
      result.providers[p] = {
        enabled: oauthEnabled(p),          // is "Sign in with …" available on this server?
        connected,
        profile: connected ? { name: name || null, email: email || null } : null,
        scopes: t?.scope ? String(t.scope).split(/[ ,]+/).filter(Boolean) : []
      };
    }
    res.json(result);
  });

  /* Tiny capability probe so the frontend can hide/disable OAuth buttons cleanly. */
  app.get('/auth/config', (req, res) => {
    res.json({
      oauth: {
        linkedin: { enabled: oauthEnabled('linkedin') },
        indeed: { enabled: oauthEnabled('indeed') }
      },
      auth: {
        google: { enabled: googleEnabled() },
        dev: { enabled: allowDevLogin() }
      }
    });
  });

  app.post('/auth/:provider/logout', (req, res) => {
    const p = req.params.provider;
    if (req.session.tokens) delete req.session.tokens[p];
    res.clearCookie(oauthStatusCookieName(p), { httpOnly: true, sameSite: config.COOKIE_SAMESITE, secure: config.COOKIE_SECURE });
    res.json({ ok: true });
  });
}
