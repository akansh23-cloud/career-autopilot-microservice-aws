# billing-service

Owns Razorpay payments and subscription status: `/api/payments/create-order`,
`/api/payments/verify`, `/api/payments/webhook`,
`/api/payments/subscription-status`.

**Status: EXTRACTED + CUT OVER** (set `BILLING_SERVICE_URL` on the BFF).
Handlers moved verbatim from `legacy/monolith/server.js` (~lines 3995–4105).

Critical invariants preserved:
- Plan amounts are mapped on the backend ONLY (`PLAN_AMOUNTS`); the client
  never sets price.
- `/api/payments/webhook` receives the EXACT raw bytes (raw-body path in this
  service AND a parse-free streaming proxy in the BFF), so the Razorpay HMAC
  verifies byte-for-byte. Covered by this service's contract tests and the
  BFF proxy tests.
- Signature checks use `crypto.timingSafeEqual`.
- Admin accounts get `400 admin_full_access` on create-order, same as before.
- Persistence via `subscriptionRepository.js`, a whitelisted facade over
  `@career-autopilot/legacy-compat` (TEMPORARY adapter).
- Emits `PaymentSucceeded` / `PlanChanged` via the outbox (non-blocking).

Env: `BILLING_SERVICE_PORT` (default 4012) + existing `RAZORPAY_KEY_ID`,
`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ADMIN_EMAILS`,
`MONGODB_URI`, `SESSION_SECRET`.
