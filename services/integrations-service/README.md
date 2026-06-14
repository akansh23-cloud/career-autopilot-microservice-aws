# integrations-service

Owns the **GitHub integration** for the Career Proof Profile
(`/api/integrations/github/*`).

**Status: EXTRACTED + READY TO CUT OVER** (set `INTEGRATIONS_SERVICE_URL` on the BFF).
Until set, the BFF default-routes `/api/integrations/*` to the monolith.

## Route ownership

Handlers lifted verbatim into `src/api/http/githubIntegration.routes.js`
(from `legacy/monolith/server.js` ~4710–5043), with the `githubReturnTo` /
`buildReturn` helpers copied byte-identical:

- OAuth identity: `config | connect | callback | status | sync`, `DELETE /api/integrations/github`
- GitHub App: `app/install | app/callback | app/sync-repos`, `DELETE app/installations/:id`
- Repositories: `repositories`, `repositories/:repoId/analyze | link-project | import-project`, `PATCH repositories/:repoId/visibility`
- `POST /api/integrations/github/webhook` — **raw-body** receiver, HMAC over exact bytes

The OAuth/App engine (`githubIntegrationEngine`: AES-256-GCM token encryption,
per-request installation-token minting, ownership checks, Career Proof Score
contribution bounded at +30) is imported byte-identical from
`@career-autopilot/legacy-engines`.

### Webhook raw-body compatibility

`app.js` registers `rawBodyPaths: ['/api/integrations/github/webhook']` — the
same rule as the monolith (`server.js` line 99). The BFF streams request bodies
unparsed, so `X-Hub-Signature-256` HMAC verification sees the exact bytes. This
is covered by a contract test (valid HMAC → 200, tampered → 401, unconfigured → 200 ignored).

### Conflict notes

- **GitHub verification overlap with project-service**: the *public, OAuth-less*
  repo analysis (`/api/projects/analyze-github`) stays in **project-service**
  (it never touched these collections). The OAuth/App-token flows and the
  `github_*` collections are integration-owned and live here.
- **Admin-only credential management** is NOT integration-owned and remains on
  the monolith (`/api/admin/*` stays pinned to monolith in the BFF).
- Placeholder LinkedIn/Indeed connectors are not present as integration routes
  in the monolith, so none were fabricated here.

## Env vars (all names preserved, all optional/degrade-safe)

`INTEGRATIONS_SERVICE_PORT` (default 4011) plus:
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_OAUTH_CALLBACK_URL`,
`GITHUB_OAUTH_SCOPES`, `GITHUB_APP_ID`, `GITHUB_APP_NAME`,
`GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`,
`GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_INSTALLATION_CALLBACK_URL`,
`OAUTH_TOKEN_ENCRYPTION_KEY`, plus `MONGODB_URI`, `SESSION_SECRET`, `FRONTEND_ORIGIN`.

## Rollback

- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `INTEGRATIONS_SERVICE_URL` → `/api/integrations/*` falls back to monolith.

## Local run

```
INTEGRATIONS_SERVICE_PORT=4011 node services/integrations-service/src/server.js
```

## Contract tests

```
pnpm --filter @career-autopilot/integrations-service test
```
