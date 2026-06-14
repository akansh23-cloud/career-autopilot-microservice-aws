# Model Inventory — MongoDB collections (unchanged during migration)

Source of truth: `packages/legacy-compat/src/db.js` — a byte-identical copy of the
monolith's `db.js` (which remains in `legacy/monolith/` untouched). Collection names
are Mongoose defaults (pluralized model names) unless overridden in the schema.

**Invariant:** no collection is renamed, reshaped or re-keyed during the strangler
migration. Extracted services reach these models ONLY through their per-service
repository facade over `@career-autopilot/legacy-compat`. In Phase 6 each model is
rewritten inside its owning service against the SAME collection, then deleted from
legacy-compat.

Additional platform collections introduced by the migration:
- `platform_outbox_events` — transactional outbox (packages/event-bus). Additive only.
- `sessions` — express-session Mongo store (pre-existing; shared by all services + monolith).

| Model | Future owning service |
|-------|----------------------|
| Activity | tracker-service |
| Application | tracker-service |
| CollaborationApplication | marketplace-service |
| ErrorLog | admin-ops-service |
| GithubAudit | integrations-service |
| GithubConnection | integrations-service |
| GithubInstallation | integrations-service |
| GithubRepoAnalysis | integrations-service |
| GithubRepository | integrations-service |
| Inspiration | career-intelligence-service |
| MarketplaceListing | marketplace-service |
| NetworkProfile | marketplace-service |
| Outreach | outreach-service |
| PatentActivity | patent-service |
| PatentDisclosure | patent-service |
| PatentFeedback | patent-service |
| PatentIdea | patent-service |
| PatentRecord | patent-service |
| PriorArtRecord | patent-service |
| ProjectArchitectureSpec | project-service |
| ProjectClone | project-service |
| ProjectEngagement | project-service |
| ProjectReview | project-service |
| ProjectRoadmap | project-service |
| ProjectSubmission | project-service |
| ProjectWorkspace | project-service |
| ReferralPost | marketplace-service |
| ReferralRequest | marketplace-service |
| Resume | resume-service |
| ResumeAnalysis | resume-service |
| ResumeVersion | resume-service |
| SavedListing | jobs-service |
| Shortlist | tracker-service |
| SkillXp | project-service |
| SupportTicket | support-service |
| UsageCounter | billing-service (quota counters; written by service-kit quota middleware) |
| User | auth-service |
| UserProject | project-service |
| UserState | profile-service |

Total Mongoose models: **39**. `db.js` exports **~172** functions; each service facade whitelists only the slice it owns (see services/*/src/infrastructure/repositories/).
