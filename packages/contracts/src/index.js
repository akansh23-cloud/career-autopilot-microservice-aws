/* ============================================================================
   @career-autopilot/contracts — typed (zod) event contracts shared by every
   service and worker. Versioned: bump `version` on breaking payload changes
   and keep old handlers until consumers migrate.
   ============================================================================ */
import { z } from 'zod';

const base = {
  eventId: z.string().min(8),
  occurredAt: z.string().datetime(),
  version: z.literal(1).default(1),
  correlationId: z.string().optional(),
};
const actor = { userId: z.string().optional(), email: z.string().email().optional() };

export const EventSchemas = {
  UserRegistered: z.object({ ...base, ...actor, provider: z.string().default('google'), name: z.string().nullable().optional() }),
  UserProfileUpdated: z.object({ ...base, ...actor, fields: z.array(z.string()).default([]) }),
  ResumeUploaded: z.object({ ...base, ...actor, resumeHash: z.string().optional(), source: z.string().optional() }),
  ResumeAnalyzed: z.object({ ...base, ...actor, resumeHash: z.string().optional(), score: z.number().optional(), scoringVersion: z.string().optional() }),
  ResumeTailored: z.object({ ...base, ...actor, targetRole: z.string().optional(), jdHash: z.string().optional() }),
  JobSearchRequested: z.object({ ...base, ...actor, query: z.string().optional(), location: z.string().optional(), sources: z.array(z.string()).default([]) }),
  JobVerified: z.object({ ...base, jobId: z.string(), url: z.string().optional(), verified: z.boolean() }),
  JobSaved: z.object({ ...base, ...actor, jobId: z.string(), title: z.string().optional(), company: z.string().optional() }),
  ApplicationStageChanged: z.object({ ...base, ...actor, jobId: z.string().optional(), from: z.string().optional(), to: z.enum(['saved', 'applied', 'interview', 'offer', 'rejected']).or(z.string()) }),
  ContactSearchCompleted: z.object({ ...base, ...actor, company: z.string().optional(), resultCount: z.number().int().nonnegative().default(0), providers: z.array(z.string()).default([]) }),
  ProjectCreated: z.object({ ...base, ...actor, projectId: z.string(), title: z.string().optional(), origin: z.string().optional() }),
  ProjectWorkspaceGenerated: z.object({ ...base, ...actor, projectId: z.string(), workspaceId: z.string().optional() }),
  ProjectVerified: z.object({ ...base, ...actor, projectId: z.string(), verdict: z.string().optional(), xpAwarded: z.number().optional() }),
  StarterPackGenerated: z.object({ ...base, ...actor, projectId: z.string(), packId: z.string().optional() }),
  MarketplaceListingCreated: z.object({ ...base, ...actor, listingId: z.string(), listingType: z.string().optional() }),
  CollaborationRequested: z.object({ ...base, ...actor, listingId: z.string(), targetUserId: z.string().optional() }),
  PatentIdeaGenerated: z.object({ ...base, ...actor, ideaId: z.string(), domain: z.string().optional() }),
  PriorArtSearchCompleted: z.object({ ...base, ...actor, ideaId: z.string(), recordCount: z.number().int().nonnegative().default(0) }),
  PatentDisclosureGenerated: z.object({ ...base, ...actor, ideaId: z.string(), disclosureId: z.string().optional() }),
  GithubConnected: z.object({ ...base, ...actor, handle: z.string().optional(), installation: z.boolean().default(false) }),
  GithubRepoSynced: z.object({ ...base, ...actor, repoCount: z.number().int().nonnegative().default(0) }),
  PaymentSucceeded: z.object({ ...base, ...actor, planId: z.string(), orderId: z.string().optional(), paymentId: z.string().optional(), amount: z.number().optional(), source: z.string().default('razorpay') }),
  PlanChanged: z.object({ ...base, ...actor, planId: z.string(), previousPlanId: z.string().optional(), source: z.string().optional() }),
  UsageLimitConsumed: z.object({ ...base, ...actor, feature: z.string(), used: z.number().optional(), limit: z.number().optional() }),
  SupportTicketCreated: z.object({ ...base, ...actor, ticketId: z.string().optional(), subject: z.string().optional(), category: z.string().optional(), priority: z.string().optional() }),
  AdminVerificationCompleted: z.object({ ...base, ...actor, subjectId: z.string(), subjectType: z.string().default('project'), verdict: z.string().optional() }),
  AccountDeletionScheduled: z.object({ ...base, ...actor, graceDays: z.number().int().positive().default(7) }),
};

export const EVENT_NAMES = Object.freeze(Object.keys(EventSchemas));

/** Build a validated event envelope. Throws ZodError on invalid payload. */
export function makeEvent(name, payload = {}) {
  const schema = EventSchemas[name];
  if (!schema) throw new Error(`Unknown event: ${name}`);
  const body = schema.parse({
    eventId: payload.eventId || cryptoRandomId(),
    occurredAt: payload.occurredAt || new Date().toISOString(),
    version: 1,
    ...payload,
  });
  return { name, payload: body };
}

function cryptoRandomId() {
  return 'evt_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
