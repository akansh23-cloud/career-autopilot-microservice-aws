/* TEMPORARY ADAPTER (strangler): whitelists the project-domain data functions
   project-service owns from @career-autopilot/legacy-compat. Same collections
   (user_projects, project_workspaces, project_architecture_specs,
   project_submissions, skill_xp, user_states, ...) and same schemas as the
   monolith. Replace with service-owned models in Phase 6.

   This object is also injected as `db` into the monolith route modules mounted
   from @career-autopilot/legacy-engines (project-intelligence / project-builder
   / architecture / workspace / project-store), so it must expose every db.*
   method those modules call. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const mongooseInstance = () => db.mongooseInstance?.() ?? null;

/* ---- project submissions + skill XP (inline /api/projects/submit, /api/skills/*) ---- */
export const saveProjectSubmission = (a) => db.saveProjectSubmission(a);
export const listProjectSubmissions = (a) => db.listProjectSubmissions(a);
export const applySkillVerification = (a) => db.applySkillVerification(a);
export const getSkillXpSummary = (a) => db.getSkillXpSummary(a);
export const getVerifiedSkills = (a) => db.getVerifiedSkills(a);

/* ---- user state (read by project-builder/workspace deps) ---- */
export const getUserState = (a) => db.getUserState(a);
export const patchUserState = (a) => db.patchUserState(a);

/* ---- architecture specs (architectureRoutes + workspace) ---- */
export const saveArchitectureSpec = (a) => db.saveArchitectureSpec(a);
export const getLatestArchitectureSpec = (a) => db.getLatestArchitectureSpec(a);
export const listArchitectureSpecVersions = (a) => db.listArchitectureSpecVersions(a);

/* ---- project workspace (workspaceRoutes) ---- */
export const getProjectWorkspace = (a) => db.getProjectWorkspace(a);
export const saveProjectWorkspace = (a) => db.saveProjectWorkspace(a);
export const saveWorkspaceUiState = (a) => db.saveWorkspaceUiState(a);
export const saveWorkspaceStarterPackMeta = (a) => db.saveWorkspaceStarterPackMeta(a);

/* ---- user projects store (projectStoreRoutes) ---- */
export const saveUserProject = (a) => db.saveUserProject(a);
export const getUserProject = (a) => db.getUserProject(a);
export const listUserProjects = (a) => db.listUserProjects(a);
export const updateUserProjectProgress = (a) => db.updateUserProjectProgress(a);
export const deleteUserProject = (a) => db.deleteUserProject(a);
export const syncUserProjects = (a) => db.syncUserProjects(a);
