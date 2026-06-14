/* TEMPORARY ADAPTER (strangler): whitelists the DB functions the career-
   intelligence routes invoke directly from @career-autopilot/legacy-compat.
   The collective-search core is read-mostly; the two "bridge" endpoints
   (create-project → saveProjectWorkspace, send-to-patent → createPatentIdeas)
   write to the project_workspaces / patent_ideas collections. Those writes are
   preserved EXACTLY as in the monolith (same collections/shapes); full
   ownership of those collections transfers to project-service / patent-service
   when they cut over. Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const createPatentIdeas = (a) => db.createPatentIdeas(a);
export const saveProjectWorkspace = (a) => db.saveProjectWorkspace(a);
