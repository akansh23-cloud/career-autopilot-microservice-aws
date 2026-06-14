/* Serverless-safe OAuth connection-status cookie (extracted verbatim from
   server.js): HMAC-signed httpOnly cookie carrying ONLY connection status +
   display name/email — never tokens. */
import * as config from '@career-autopilot/config';
import { signValue, verifyValue, readRawCookie } from '@career-autopilot/auth-sdk';

export function oauthStatusCookieName(p) { return `ca_oauth_${p}`; }

export function setOAuthStatusCookie(res, p, payload) {
  res.cookie(oauthStatusCookieName(p), signValue(payload), {
    httpOnly: true, sameSite: config.COOKIE_SAMESITE, secure: config.COOKIE_SECURE,
    maxAge: 1000 * 60 * 60 * 24 * 30
  });
}

export function readOAuthStatusCookie(req, p) { return verifyValue(readRawCookie(req, oauthStatusCookieName(p))); }
