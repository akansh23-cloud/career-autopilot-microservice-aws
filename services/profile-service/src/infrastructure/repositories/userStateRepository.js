/* TEMPORARY ADAPTER (strangler): whitelists the user-state functions
   profile-service owns from @career-autopilot/legacy-compat. Same
   `user_states` collection/schema as the monolith. Replace with
   service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const getUserState = (args) => db.getUserState(args);
export const patchUserState = (args) => db.patchUserState(args);
