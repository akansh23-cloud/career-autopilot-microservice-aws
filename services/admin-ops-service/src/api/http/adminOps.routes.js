/* ============================================================================
   Admin & Ops routes — moved VERBATIM from:
   - legacy/monolith/server/routes/opsRoutes.js (whole file): /api/health,
     /api/ready, /api/admin/errors, /api/account/export, DELETE /api/account
   - legacy/monolith/server.js (~lines 2912–2961): parseDirectoryQuery and
     the /api/admin/users* directory routes.
   Paths, response shapes and status codes are unchanged. The deps that
   opsRoutes received via injection (requireAuth, requireAdmin, currentUser,
   db, logger) now come from the auth-sdk and the repository facade.
   ============================================================================ */
import { requireAuth, requireAdmin, currentUser, persistenceStatus } from '@career-autopilot/auth-sdk';
import { logger } from '@career-autopilot/logger';
import { makeEvent } from '@career-autopilot/contracts';
import { safeEnqueue } from '@career-autopilot/event-bus';
import * as repo from '../../infrastructure/repositories/adminRepository.js';

const userOf = (req) => {
  const u = currentUser(req) || {};
  return { userId: u.id || u._id || '', email: u.email || '' };
};

// Parse + clamp directory query params (all optional, all safe defaults).
export function parseDirectoryQuery(q = {}) {
  const filters = {
    q: String(q.q || '').slice(0, 120),
    skill: String(q.skill || '').slice(0, 60),
    speciality: String(q.speciality || '').slice(0, 60),
    targetRole: String(q.targetRole || '').slice(0, 80),
    experienceLevel: String(q.experienceLevel || '').slice(0, 40),
    location: String(q.location || '').slice(0, 80),
    userType: String(q.userType || '').slice(0, 40),
    minCompletion: Math.max(0, Math.min(100, Number(q.minCompletion) || 0)),
    projectStatus: ['completed', 'none'].includes(String(q.projectStatus)) ? String(q.projectStatus) : '',
    recruiterVisible: q.recruiterVisible === 'true' || q.recruiterVisible === true,
    activity: ['active', 'inactive'].includes(String(q.activity)) ? String(q.activity) : '',
  };
  const sort = ['xp', 'active', 'completion', 'projects', 'created', 'name'].includes(String(q.sort)) ? String(q.sort) : 'xp';
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.max(1, Math.min(100, Number(q.pageSize) || 24));
  return { filters, sort, page, pageSize };
}

export function registerAdminOpsRoutes(app, { outbox = null } = {}) {
  /* ============ GET /api/health — liveness (never touches the DB) ============ */
  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      requestId: req.requestId || null,
      db: repo.dbEnabled() ? 'configured' : 'off',
      ai: !!process.env.ANTHROPIC_API_KEY,
      degraded: { db: !repo.dbEnabled(), ai: !process.env.ANTHROPIC_API_KEY },
      time: new Date().toISOString(),
    });
  });

  /* ============ GET /api/ready — readiness (real DB ping) ============ */
  app.get('/api/ready', async (req, res) => {
    if (!repo.dbEnabled()) {
      // DB intentionally off → the app is ready in degraded (local-first) mode.
      return res.json({ ok: true, db: 'off', degraded: true, time: new Date().toISOString() });
    }
    try {
      await repo.connectDB();
      res.json({ ok: true, db: 'connected', degraded: false, time: new Date().toISOString() });
    } catch (e) {
      res.status(503).json({ ok: false, db: 'unreachable', degraded: true, message: e.message });
    }
  });

  /* ============ GET /api/admin/errors — paginated error feed ============ */
  app.get('/api/admin/errors', requireAuth, requireAdmin, async (req, res) => {
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 50;
    const result = await repo.listErrorLogs?.({ page, pageSize }) || { ok: false, reason: 'db_off', errors: [], total: 0 };
    res.json({ ...result, db: repo.dbEnabled() || false });
  });

  /* ============ Admin user directory (server.js ~2933–2961) ============ */
  app.get('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
    const { filters, sort, page, pageSize } = parseDirectoryQuery(req.query || {});
    const result = await repo.adminListUsers({ filters, sort, page, pageSize, adminEmailSet: repo.adminEmailSet() });
    res.json(result);
  });

  app.get('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
    const result = await repo.adminGetUserDetail({ id: req.params.id, adminEmailSet: repo.adminEmailSet() });
    const code = result.ok ? 200 : (result.reason === 'not_found' ? 404 : result.reason === 'bad_request' ? 400 : 200);
    res.status(code).json(result);
  });

  app.patch('/api/admin/users/:id/visibility', requireAuth, requireAdmin, async (req, res) => {
    const recruiterVisible = req.body?.recruiterVisible === true || req.body?.recruiterVisible === 'true';
    const result = await repo.adminSetVisibility({ id: req.params.id, recruiterVisible });
    res.status(persistenceStatus(result)).json({ ...result, db: repo.dbEnabled() });
  });

  app.patch('/api/admin/users/:id/admin-notes', requireAuth, requireAdmin, async (req, res) => {
    const result = await repo.adminSetNotes({ id: req.params.id, adminNotes: req.body?.adminNotes });
    res.status(persistenceStatus(result)).json({ ...result, db: repo.dbEnabled() });
  });

  app.patch('/api/admin/users/:id/featured', requireAuth, requireAdmin, async (req, res) => {
    const featuredTalent = req.body?.featuredTalent === true || req.body?.featuredTalent === 'true';
    const result = await repo.adminSetFeatured({ id: req.params.id, featuredTalent });
    res.status(persistenceStatus(result)).json({ ...result, db: repo.dbEnabled() });
  });

  /* ============ GET /api/account/export — DPDP full data export ============ */
  app.get('/api/account/export', requireAuth, async (req, res) => {
    try {
      if (!repo.dbEnabled()) {
        return res.json({
          ok: true, db: 'off',
          message: 'No server-side data is stored for this account (database disabled). Your data lives only in this browser.',
          collections: {},
        });
      }
      const result = await repo.exportUserData(userOf(req));
      res.setHeader('Content-Disposition', 'attachment; filename="career-autopilot-export.json"');
      res.json(result);
    } catch (err) {
      logger?.error?.('Account export failed', { message: err.message });
      res.status(500).json({ ok: false, error: 'export_failed' });
    }
  });

  /* ============ DELETE /api/account — soft delete + 7-day grace ============
     Requires the explicit confirmation body { confirm: 'DELETE' } so a
     stray client call can never schedule a deletion. Signing back in
     during the grace window cancels it (handled in db.upsertUser). The
     expired-deletion sweep also runs here, piggybacked, so no cron is
     required for the cascade to eventually happen. */
  app.delete('/api/account', requireAuth, async (req, res) => {
    try {
      if (String(req.body?.confirm || req.query?.confirm || '') !== 'DELETE') {
        return res.status(400).json({
          ok: false, error: 'confirmation_required',
          message: 'Send { "confirm": "DELETE" } to schedule account deletion. You have a 7-day grace window; signing back in cancels it.',
        });
      }
      if (!repo.dbEnabled()) {
        return res.json({ ok: true, db: 'off', message: 'No server-side data to delete (database disabled). Clear this browser\'s site data to remove local copies.' });
      }
      const result = await repo.softDeleteAccount(userOf(req));
      // Opportunistic sweep of accounts whose grace window already expired.
      repo.purgeExpiredDeletions({ limit: 5 }).catch(() => {});
      try {
        const u = userOf(req);
        safeEnqueue(outbox, makeEvent('AccountDeletionScheduled', {
          userId: u.userId ? String(u.userId) : undefined,
          email: u.email || undefined,
        }));
      } catch { /* event plumbing must never break account deletion */ }
      // End this session: the account is now scheduled for deletion.
      if (result.ok && req.session) { try { req.session.destroy(() => {}); } catch { /* noop */ } }
      res.json(result);
    } catch (err) {
      logger?.error?.('Account delete failed', { message: err.message });
      res.status(500).json({ ok: false, error: 'delete_failed' });
    }
  });
}
