/* TEMPORARY ADAPTER (strangler): whitelists the support-domain persistence
   functions from @career-autopilot/legacy-compat. Same `tickets` collection
   as the monolith. Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const getUser = (args) => db.getUser(args);
export const createTicket = (args) => db.createTicket(args);
export const ticketsByUser = (args) => db.ticketsByUser(args);
