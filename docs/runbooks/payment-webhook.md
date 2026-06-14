# Runbook: payment webhook failures

Symptoms: Razorpay dashboard shows webhook retries / signature failures.

1. `invalid_signature` (400): the HMAC must be computed over the EXACT bytes.
   Check nothing between Razorpay and billing-service parses/re-serializes the
   body. The BFF is parse-free by design; any other proxy (nginx, etc.) must
   not transform bodies. Confirm `RAZORPAY_WEBHOOK_SECRET` matches dashboard.
2. `webhook_not_configured` (503): secret env var missing on billing-service.
3. Verify route ownership: `curl <bff>/gateway/routes` — `/api/payments` must
   point at billing-service (or monolith pre-cutover; both verify identically).
4. Replay safety: handler is idempotent per payment (saveSubscription
   upserts); Razorpay retries are safe.
5. User paid but plan not active: check `payment.captured` reached us
   (Razorpay logs), then `subscription-status` for that user; `verify` path
   (browser) and webhook path are independent — either one activates.
