/* TEMPORARY ADAPTER (strangler): whitelists the patent-domain data functions
   patent-service owns from @career-autopilot/legacy-compat. Same collections
   (patent_records, patent_ideas, prior_art_records, patent_disclosures,
   patent_feedback, patent_activity) and schemas as the monolith. Replace with
   service-owned models in Phase 6.

   Also injected as `db` into the monolith problem-intelligence route module
   (mounted via legacy-engines), so it must expose every db.* method that
   module calls (createPatentIdeas, dbEnabled). */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const mongooseInstance = () => db.mongooseInstance?.() ?? null;

/* legacy Patent records + dashboards */
export const savePatentRecord = (a) => db.savePatentRecord(a);
export const listPatentRecords = (a) => db.listPatentRecords(a);
export const deletePatentRecord = (a) => db.deletePatentRecord(a);
export const patentDashboard = (a) => db.patentDashboard(a);
export const patentOsDashboard = (a) => db.patentOsDashboard(a);

/* Patent OS ideas */
export const createPatentIdeas = (a) => db.createPatentIdeas(a);
export const listPatentIdeas = (a) => db.listPatentIdeas(a);
export const getPatentIdea = (a) => db.getPatentIdea(a);
export const updatePatentIdea = (a) => db.updatePatentIdea(a);
export const deletePatentIdea = (a) => db.deletePatentIdea(a);
export const recordIdeaVersion = (a) => db.recordIdeaVersion(a);

/* prior art */
export const addPriorArtRecord = (a) => db.addPriorArtRecord(a);
export const listPriorArtRecords = (a) => db.listPriorArtRecords(a);
export const deletePriorArtRecord = (a) => db.deletePriorArtRecord(a);

/* disclosures */
export const savePatentDisclosure = (a) => db.savePatentDisclosure(a);
export const getPatentDisclosure = (a) => db.getPatentDisclosure(a);
export const listPatentDisclosures = (a) => db.listPatentDisclosures(a);

/* feedback + activity */
export const recordPatentFeedback = (a) => db.recordPatentFeedback(a);
export const listPatentFeedback = (a) => db.listPatentFeedback(a);
export const listPatentActivity = (a) => db.listPatentActivity(a);
