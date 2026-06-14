/* TEMPORARY ADAPTER (strangler): whitelists the GitHub-integration data
   functions integrations-service owns from @career-autopilot/legacy-compat.
   Same collections (github_connections, github_installations,
   github_repositories, github_repo_analyses, github_audit) and schemas as the
   monolith. Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const mongooseInstance = () => db.mongooseInstance?.() ?? null;

/* Mongoose model used directly by app installation webhook/admin handlers. */
export const GithubInstallation = db.GithubInstallation;

/* connection (OAuth identity) */
export const getGithubConnectionRaw = (a) => db.getGithubConnectionRaw(a);
export const saveGithubConnection = (a) => db.saveGithubConnection(a);
export const updateGithubStats = (a) => db.updateGithubStats(a);
export const disconnectGithubConnection = (a) => db.disconnectGithubConnection(a);
export const githubConnectionDTO = (a, opts) => db.githubConnectionDTO(a, opts);
export const githubSummary = (a) => db.githubSummary(a);

/* installations (GitHub App) */
export const saveGithubInstallation = (a) => db.saveGithubInstallation(a);
export const listGithubInstallations = (a) => db.listGithubInstallations(a);
export const setInstallationStatus = (a) => db.setInstallationStatus(a);
export const disconnectInstallation = (a) => db.disconnectInstallation(a);

/* repositories + analysis */
export const syncGithubRepositories = (a) => db.syncGithubRepositories(a);
export const listGithubRepositories = (a) => db.listGithubRepositories(a);
export const getOwnedRepository = (a) => db.getOwnedRepository(a);
export const saveRepoAnalysis = (a) => db.saveRepoAnalysis(a);
export const getLatestRepoAnalysis = (a) => db.getLatestRepoAnalysis(a);
export const setRepoVisibility = (a) => db.setRepoVisibility(a);
export const linkRepoToProject = (a) => db.linkRepoToProject(a);

/* audit */
export const logGithubAudit = (a) => db.logGithubAudit(a);
