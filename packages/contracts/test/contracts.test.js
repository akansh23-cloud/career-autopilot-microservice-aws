import { test } from 'node:test';
import assert from 'node:assert';
import { EventSchemas, EVENT_NAMES, makeEvent } from '../src/index.js';

test('all 26 required events (plus AccountDeletionScheduled) are defined', () => {
  const required = ['UserRegistered','UserProfileUpdated','ResumeUploaded','ResumeAnalyzed','ResumeTailored','JobSearchRequested','JobVerified','JobSaved','ApplicationStageChanged','ContactSearchCompleted','ProjectCreated','ProjectWorkspaceGenerated','ProjectVerified','StarterPackGenerated','MarketplaceListingCreated','CollaborationRequested','PatentIdeaGenerated','PriorArtSearchCompleted','PatentDisclosureGenerated','GithubConnected','GithubRepoSynced','PaymentSucceeded','PlanChanged','UsageLimitConsumed','SupportTicketCreated','AdminVerificationCompleted','AccountDeletionScheduled'];
  for (const name of required) assert.ok(EventSchemas[name], `missing ${name}`);
  assert.strictEqual(EVENT_NAMES.length, required.length);
});

test('makeEvent stamps envelope and validates', () => {
  const e = makeEvent('PaymentSucceeded', { planId: 'pro', email: 'a@b.com' });
  assert.strictEqual(e.name, 'PaymentSucceeded');
  assert.ok(e.payload.eventId);
  assert.ok(e.payload.occurredAt);
  assert.throws(() => makeEvent('PaymentSucceeded', { email: 'a@b.com' })); // planId required
  assert.throws(() => makeEvent('NopeEvent', {}));
});
