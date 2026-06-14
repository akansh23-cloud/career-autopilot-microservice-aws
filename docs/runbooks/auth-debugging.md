# Runbook: auth / login issues

1. `/auth/me` returns authenticated:false after login:
   - Same `SESSION_SECRET` on auth-service, the BFF target services AND the
     monolith? (signed `ca_user` won't verify across mismatched secrets)
   - Cookies crossing origins? Everything must be same-origin via the BFF;
     check `FRONTEND_ORIGIN` and `COOKIE_SECURE`/`SAMESITE` for the deploy.
2. Google OAuth redirect mismatch: `GOOGLE_REDIRECT_URI` must match the
   Google console EXACTLY and resolve to the BFF origin (it proxies to
   auth-service).
3. `bad_state` on connector callback: session not persisted between start and
   callback — Mongo session store down, or bare-dev MemoryStore across two
   processes (ADR-0003).
4. Dev login 403: `ALLOW_DEV_LOGIN` rules — explicit `1` enables, `0`
   disables, auto only when Google is unconfigured and not production.
5. requireAdmin 403: email in `ADMIN_EMAILS` (comma-separated, lowercased)?
