/* /apply/:provider/submit — moved VERBATIM from legacy/monolith/server.js
   (~line 1696). In the monolith /apply is in PROTECTED_PREFIXES, so the
   route is mounted behind requireAuth here too. */
import { requireAuth } from '@career-autopilot/auth-sdk';

export function registerApplyRoutes(app) {
  app.post('/apply/:provider/submit', requireAuth, (req, res) => {
    const p = req.params.provider;
    if (!req.session.tokens?.[p]?.access_token) return res.status(401).json({ error: `${p} OAuth not connected` });
    // Intentionally NOT auto-submitting. Official apply submission needs provider-approved apply scopes/API.
    res.status(202).json({
      submitted: false,
      message: 'OAuth is connected, but official auto-submit is not enabled. Use the assisted manual apply flow, or add approved provider API logic here.'
    });
  });
}
