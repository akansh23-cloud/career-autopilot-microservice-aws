/* TEMPORARY ADAPTER (strangler): whitelists the resume persistence functions
   resume-service owns from @career-autopilot/legacy-compat. Same collections
   (resumes, resume_analyses, resume_versions) and schemas as the monolith.
   Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const saveResumeSnapshot = (a) => db.saveResumeSnapshot(a);
export const findResumeAnalysis = (a) => db.findResumeAnalysis(a);
export const saveResumeAnalysis = (a) => db.saveResumeAnalysis(a);
export const listResumeVersions = (a) => db.listResumeVersions(a);
export const saveResumeVersion = (a) => db.saveResumeVersion(a);
export const deleteResumeVersion = (a) => db.deleteResumeVersion(a);
export const getVerifiedSkills = (a) => db.getVerifiedSkills(a);
export const listProjectSubmissions = (a) => db.listProjectSubmissions(a);
