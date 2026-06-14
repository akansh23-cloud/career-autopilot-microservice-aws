/* TEMPORARY ADAPTER (strangler): whitelists the user-identity functions
   auth-service owns from @career-autopilot/legacy-compat. Same collections,
   same schemas as the monolith. Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const upsertUser = (args) => db.upsertUser(args);
export const getUser = (args) => db.getUser(args);
export const publicUser = (u) => db.publicUser(u);
export const mongooseInstance = () => db.mongooseInstance?.() ?? null;
