/* ============================================================================
   marketplace-service — Project Marketplace, Readiness, Recruiter candidates,
   and the Networking / Referral OS.

   Handler bodies + their deterministic helpers lifted VERBATIM from
   legacy/monolith/server.js. Paths, request/response shapes and status codes
   unchanged. Deterministic engines (marketplace scoring + sort + listing
   taxonomy, readiness scoring) come from @career-autopilot/legacy-engines.
   Plan/role resolution uses the shared subscriptions + access modules from
   @career-autopilot/legacy-compat (same source as the monolith).

   Route groups owned here:
     /api/marketplace/listings (+ /:id, /:id/save, /saved, /:id/clone, /:id/apply,
        /:id/review, /:id/:kind(shortlist|contact|report))
     /api/readiness
     /api/recruiter/candidates            (requireAdmin)
     /api/network/* (profile, profile/:userId, leaderboards, candidates, posts
        (+ /:id, /:id/report), requests, shortlists)

   NOT owned here:
     - /api/skills/*  → PROJECT-owned (skill-XP ledger). The BFF rule was moved
       from marketplace to project; this service does not implement /api/skills.
     - /api/admin/marketplace/*, /api/admin/verification-queue,
       /api/admin/readiness-overview, /api/admin/users → stay on the monolith
       (admin-pinned in the BFF).
   ============================================================================ */
import {
  requireAuth, requireAdmin, currentUser, generationLimiter, persistenceStatus,
} from '@career-autopilot/auth-sdk';
import {
  validateBody, marketplaceListingSchema, collaborationApplySchema, listingReviewSchema,
  networkPostSchema, networkRequestSchema,
} from '@career-autopilot/validation';
import { logger } from '@career-autopilot/logger';
import {
  computeMarketplaceScore, sortComparator, LISTING_TYPES, LISTING_CTAS,
  computeReadiness, READINESS_CATEGORIES,
} from '@career-autopilot/legacy-engines';
import { subscriptions as subs, access } from '@career-autopilot/legacy-compat';
import * as db from '../../infrastructure/repositories/marketplaceRepository.js';

export function registerMarketplaceCoreRoutes(app) {
  /* ---- deterministic helpers (verbatim from monolith) ---- */
async function marketplaceViewer(req) {
  const u = currentUser(req);
  if (!u) return {};
  let targetRole = '';
  let verifiedSkills = [];
  try {
    const state = await db.getUserState({ userId: u.id, email: u.email });
    targetRole = state?.resume?.targetRole || state?.profile?.targetRole || '';
    verifiedSkills = await db.getVerifiedSkills({ userId: u.id, email: u.email });
  } catch { /* best-effort */ }
  return { targetRole, verifiedSkills };
}

const ctaFor = (type) => LISTING_CTAS[type] || ['save', 'report'];
const REFERRAL_WEEKLY_LIMITS = { free: 3, pro: 15, premium: 60, admin: 1000 };
function planForReq(req) {
  const email = (req.user && req.user.email) || '';
  const s = subs.getSubscription(req.user || {});
  const role = access.getUserRole(email, s.planId);
  return { planId: s.planId, role, isAdmin: role === 'admin', effectivePlan: access.effectivePlan(role, s.planId) };
}


  /* ---- Project Marketplace ---- */
app.get('/api/marketplace/listings', requireAuth, async (req, res) => {
  try {
    const q = req.query || {};
    const filters = {
      listingType: q.listingType || '', category: q.category || '', targetRole: q.targetRole || '',
      difficulty: q.difficulty || '', verificationStatus: q.verificationStatus || '',
      recruiterReady: q.recruiterReady === '1', featured: q.featured === '1',
      hasGithub: q.hasGithub === '1', hasLiveDemo: q.hasLiveDemo === '1',
      skill: q.skill || '', ownerId: q.mine === '1' ? currentUser(req)?.id : (q.ownerId || ''),
    };
    const viewer = await marketplaceViewer(req);
    let listings = await db.listMarketplaceListings({ filters, viewer, computeScore: computeMarketplaceScore });
    const sort = String(q.sort || 'trending');
    listings.sort(sortComparator(sort));
    listings = listings.map((l) => ({ ...l, ctas: ctaFor(l.listingType) }));
    res.json({ ok: true, listings, listingTypes: LISTING_TYPES, sort, db: db.dbEnabled() });
  } catch (err) {
    logger.error('Marketplace list failed', { message: err.message });
    res.status(500).json({ error: 'marketplace_failed', message: 'Could not load the marketplace.', listings: [] });
  }
});

/* Publish a listing. */
app.post('/api/marketplace/listings', requireAuth, generationLimiter, validateBody(marketplaceListingSchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.createMarketplaceListing({ userId: u?.id, email: u?.email, name: u?.name, listing: req.body, computeScore: computeMarketplaceScore });
  res.status(persistenceStatus(result)).json({ ok: result.ok, id: result.id || null, listing: result.listing || null, db: db.dbEnabled(), result });
});

/* Listing detail (increments view). */
app.get('/api/marketplace/listings/:id', requireAuth, async (req, res) => {
  const listing = await db.getMarketplaceListing({ id: req.params.id, incrementView: true });
  if (!listing) return res.status(404).json({ error: 'not_found', message: 'Listing not found.' });
  const viewer = await marketplaceViewer(req);
  const { score, parts } = computeMarketplaceScore(listing, viewer);
  const reviews = await db.listReviews({ listingId: req.params.id });
  res.json({ ok: true, listing: { ...listing, marketplaceScore: score, marketplaceScoreParts: parts, ctas: ctaFor(listing.listingType) }, reviews, db: db.dbEnabled() });
});

app.delete('/api/marketplace/listings/:id', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.deleteMarketplaceListing({ userId: u?.id, email: u?.email, id: req.params.id });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled(), result });
});

/* Save / unsave. */
app.post('/api/marketplace/listings/:id/save', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.toggleSavedListing({ userId: u?.id, email: u?.email, listingId: req.params.id });
  res.status(persistenceStatus(result)).json({ ok: result.ok, saved: result.saved, db: db.dbEnabled() });
});

app.get('/api/marketplace/saved', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const viewer = await marketplaceViewer(req);
  const listings = await db.listSavedListings({ userId: u?.id, email: u?.email, viewer, computeScore: computeMarketplaceScore });
  res.json({ ok: true, listings: listings.map((l) => ({ ...l, ctas: ctaFor(l.listingType) })), db: db.dbEnabled() });
});

/* Clone a roadmap. */
app.post('/api/marketplace/listings/:id/clone', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.cloneListing({ userId: u?.id, email: u?.email, listingId: req.params.id });
  res.status(persistenceStatus(result)).json({ ok: result.ok, roadmap: result.roadmap || null, db: db.dbEnabled() });
});

/* Apply to collaborate. */
app.post('/api/marketplace/listings/:id/apply', requireAuth, validateBody(collaborationApplySchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.applyToCollaborate({ userId: u?.id, email: u?.email, name: u?.name, listingId: req.params.id, roleApplied: req.body?.roleApplied, message: req.body?.message });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled() });
});

/* Mentor review. */
app.post('/api/marketplace/listings/:id/review', requireAuth, validateBody(listingReviewSchema), async (req, res) => {
  const u = currentUser(req);
  const result = await db.reviewListing({ userId: u?.id, email: u?.email, name: u?.name, listingId: req.params.id, rating: req.body?.rating, comment: req.body?.comment });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled() });
});

/* Engagement: shortlist (recruiter) / contact / report. */
app.post('/api/marketplace/listings/:id/:kind(shortlist|contact|report)', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.recordEngagement({ userId: u?.id, email: u?.email, listingId: req.params.id, kind: req.params.kind });
  res.status(persistenceStatus(result)).json({ ok: result.ok, db: db.dbEnabled() });
});

  /* ---- Readiness ---- */
app.get('/api/readiness', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const inputs = await db.readinessInputsFor({ userId: u?.id, email: u?.email });
  const readiness = computeReadiness(inputs);
  res.json({ ok: true, readiness, categories: READINESS_CATEGORIES, db: db.dbEnabled() });
});

  /* ---- Recruiter candidates (admin) ---- */
app.get('/api/recruiter/candidates', requireAuth, requireAdmin, async (req, res) => {
  const filters = { skill: req.query.skill || '', category: req.query.category || '', minScore: req.query.minScore || '' };
  const candidates = await db.recruiterCandidates({ filters, computeReadiness, limit: 60 });
  res.json({ ok: true, candidates, categories: READINESS_CATEGORIES, db: db.dbEnabled() });
});

  /* ---- Networking / Referral OS ---- */
app.put('/api/network/profile', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const payload = req.body?.profile || req.body || {};
  payload.name = payload.name || u?.name || 'Member';
  payload.picture = payload.picture || u?.picture || null;
  const result = await db.upsertNetworkProfile({ userId: u?.id, email: u?.email, payload });
  res.status(persistenceStatus(result)).json({ ...result, db: db.dbEnabled() });
});

/* Public / recruiter-safe view of a profile (privacy enforced server-side). */
app.get('/api/network/profile/:userId', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.getNetworkProfile({ viewerUserId: u?.id, targetUserId: req.params.userId });
  // Attach opt-in GitHub proof (private repos only ever surface a safe summary).
  if (result?.ok && !result.private) {
    try {
      const ghProof = await db.githubPublicProof({ targetUserId: req.params.userId, filterFn: ghEngine.filterPrivateRepoDataForPublicView });
      if (ghProof && (ghProof.handle || ghProof.repos.length)) result.githubProof = ghProof;
    } catch { /* GitHub proof is best-effort */ }
  }
  res.json({ ...result, db: db.dbEnabled() });
});

/* Leaderboard source: all eligible (public / published / open-to-recruiter) profiles. */
app.get('/api/network/leaderboards', requireAuth, async (req, res) => {
  const profiles = await db.listNetworkProfiles({ forRecruiter: false });
  res.json({ ok: true, profiles, db: db.dbEnabled() });
});

/* Recruiter candidate discovery (respects visibility + open-to-recruiters). */
app.get('/api/network/candidates', requireAuth, async (req, res) => {
  const profiles = await db.listNetworkProfiles({ forRecruiter: true });
  res.json({ ok: true, profiles, db: db.dbEnabled() });
});

/* Referral exchange + community feed posts. */
app.get('/api/network/posts', requireAuth, async (req, res) => {
  const posts = await db.listReferralPosts({ type: req.query.type || undefined });
  res.json({ ok: true, posts, db: db.dbEnabled() });
});
app.post('/api/network/posts', requireAuth, validateBody(networkPostSchema), async (req, res) => {
  const u = currentUser(req);
  const body = req.body || {};
  if (!body.type) return res.status(400).json({ ok: false, error: 'type_required' });
  const result = await db.createReferralPost({
    userId: u?.id, email: u?.email, name: u?.name, picture: u?.picture,
    type: String(body.type), fields: body.fields || {},
  });
  res.status(persistenceStatus(result)).json({ ...result, db: db.dbEnabled() });
});
app.delete('/api/network/posts/:id', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const result = await db.deleteReferralPost({ userId: u?.id, email: u?.email, postId: req.params.id });
  res.status(persistenceStatus(result)).json({ ...result, db: db.dbEnabled() });
});
app.post('/api/network/posts/:id/report', requireAuth, async (req, res) => {
  const result = await db.reportReferralPost({ postId: req.params.id });
  res.json({ ...result, db: db.dbEnabled() });
});

/* Referral requests — anti-spam weekly limit by plan. */
app.post('/api/network/requests', requireAuth, validateBody(networkRequestSchema), async (req, res) => {
  const u = currentUser(req);
  const { isAdmin, effectivePlan } = planForReq(req);
  const limit = REFERRAL_WEEKLY_LIMITS[effectivePlan] ?? REFERRAL_WEEKLY_LIMITS.free;
  if (!isAdmin && db.dbEnabled()) {
    const used = await db.countRecentReferralRequests({ userId: u?.id, email: u?.email, sinceMs: 7 * 86400000 });
    if (used >= limit) return res.status(429).json({ ok: false, error: 'weekly_limit_reached', limit, used });
  }
  const body = req.body || {};
  const result = await db.createReferralRequest({
    userId: u?.id, email: u?.email, toUserId: body.toUserId, postId: body.postId,
    kind: body.kind, message: body.message,
  });
  res.status(persistenceStatus(result)).json({ ...result, limit, db: db.dbEnabled() });
});

/* Recruiter shortlists. */
app.get('/api/network/shortlists', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const shortlists = await db.listShortlists({ recruiterUserId: u?.id, recruiterEmail: u?.email });
  res.json({ ok: true, shortlists, db: db.dbEnabled() });
});
app.post('/api/network/shortlists', requireAuth, async (req, res) => {
  const u = currentUser(req);
  const body = req.body || {};
  const result = await db.shortlistCandidate({
    recruiterUserId: u?.id, recruiterEmail: u?.email,
    candidateUserId: body.candidateUserId, note: body.note,
  });
  res.status(persistenceStatus(result)).json({ ...result, db: db.dbEnabled() });
});
}
