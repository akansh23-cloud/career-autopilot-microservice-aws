/* TEMPORARY ADAPTER (strangler): whitelists the tracker/dashboard read
   functions tracker-service owns from @career-autopilot/legacy-compat. Same
   collections (users, applications, resume_analyses, skill_xp,
   project_submissions, …) and user scoping as the monolith. The dashboard
   funnel/saved/applied aggregation lives in db.dashboardSummary and is
   preserved exactly. Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const getUser = (a) => db.getUser(a);
export const dashboardSummary = (a) => db.dashboardSummary(a);
export const emptyDashboardSummary = () => db.emptyDashboardSummary();
export const getVerifiedSkills = (a) => db.getVerifiedSkills(a);
export const listProjectSubmissions = (a) => db.listProjectSubmissions(a);
