/* TEMPORARY ADAPTER (strangler): whitelists the admin / ops / account
   functions admin-ops-service owns from @career-autopilot/legacy-compat.
   Same collections as the monolith. Replace with service-owned models in
   Phase 6. */
import { db, access } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();

/* Admin user directory */
export const adminListUsers = (args) => db.adminListUsers(args);
export const adminGetUserDetail = (args) => db.adminGetUserDetail(args);
export const adminSetVisibility = (args) => db.adminSetVisibility(args);
export const adminSetNotes = (args) => db.adminSetNotes(args);
export const adminSetFeatured = (args) => db.adminSetFeatured(args);
export const adminEmailSet = () => access.adminEmailSet();

/* Ops + account lifecycle (DPDP) */
export const listErrorLogs = (args) => db.listErrorLogs(args);
export const exportUserData = (args) => db.exportUserData(args);
export const softDeleteAccount = (args) => db.softDeleteAccount(args);
export const purgeExpiredDeletions = (args) => db.purgeExpiredDeletions(args);
