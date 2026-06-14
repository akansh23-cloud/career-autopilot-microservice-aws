/* Extracted VERBATIM from legacy/monolith/server.js (~lines 1165–1360):
   connector OAuth providers (LinkedIn/Indeed), Google sign-in provider,
   capability checks and the URL helper. Env var names are unchanged. */
import crypto from 'crypto';

export const providers = {
  linkedin: {
    authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    meUrl: 'https://api.linkedin.com/v2/userinfo',
    clientId: process.env.LINKEDIN_CLIENT_ID,
    clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
    redirectUri: process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:3000/auth/linkedin/callback',
    scope: process.env.LINKEDIN_SCOPE || 'openid profile email'
  },
  indeed: {
    authUrl: process.env.INDEED_AUTH_URL || 'https://secure.indeed.com/oauth/v2/authorize',
    tokenUrl: process.env.INDEED_TOKEN_URL || 'https://apis.indeed.com/oauth/v2/tokens',
    meUrl: process.env.INDEED_ME_URL || '',
    clientId: process.env.INDEED_CLIENT_ID,
    clientSecret: process.env.INDEED_CLIENT_SECRET,
    redirectUri: process.env.INDEED_REDIRECT_URI || 'http://localhost:3000/auth/indeed/callback',
    scope: process.env.INDEED_SCOPE || 'offline_access'
  }
};

export function oauthEnabled(p) {
  return !!(providers[p] && providers[p].clientId && providers[p].clientSecret
    && !/^paste-/i.test(String(providers[p].clientId))
    && !/^paste-/i.test(String(providers[p].clientSecret)));
}

export function requireProvider(req, res, next) {
  const p = req.params.provider;
  if (!providers[p]) return res.status(404).json({ error: 'Unknown provider' });
  if (!oauthEnabled(p)) {
    return res.status(400).json({
      oauthEnabled: false,
      provider: p,
      error: 'oauth_not_enabled',
      message: `Sign in with ${p === 'linkedin' ? 'LinkedIn' : 'Indeed'} is not enabled on this server. You can still add your profile URL and job preferences.`
    });
  }
  next();
}

export function randomState() { return crypto.randomBytes(24).toString('hex'); }

export const googleProvider = {
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  meUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/auth/google/callback',
  scope: process.env.GOOGLE_SCOPE || 'openid email profile'
};

export function googleEnabled() {
  const c = googleProvider;
  return !!(c.clientId && c.clientSecret
    && !/^paste-/i.test(String(c.clientId))
    && !/^paste-/i.test(String(c.clientSecret)));
}

export function allowDevLogin() {
  if (process.env.ALLOW_DEV_LOGIN === '1') return true;
  if (process.env.ALLOW_DEV_LOGIN === '0') return false;
  return !googleEnabled() && process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
}

/* Safely add query params to a returnTo URL, even one that already has a query string. */
export function buildReturn(returnTo, params) {
  try {
    const u = new URL(returnTo);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    return u.toString();
  } catch {
    const sep = returnTo.includes('?') ? '&' : '?';
    return returnTo + sep + new URLSearchParams(params).toString();
  }
}
