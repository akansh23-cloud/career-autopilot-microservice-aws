/* TEMPORARY ADAPTER (strangler): whitelists the marketplace / readiness /
   recruiter / networking data functions from @career-autopilot/legacy-compat.
   Same collections (marketplace_listings, listing_reviews, saved_listings,
   collaboration_applications, network_profiles, referral_posts,
   referral_requests, shortlists, engagement) and schemas as the monolith.
   Replace with service-owned models in Phase 6. */
import { db } from '@career-autopilot/legacy-compat';

export const dbEnabled = () => db.dbEnabled();
export const connectDB = () => db.connectDB();
export const mongooseInstance = () => db.mongooseInstance?.() ?? null;

/* used by marketplaceViewer() — read-only role/skill context */
export const getUserState = (a) => db.getUserState(a);
export const getVerifiedSkills = (a) => db.getVerifiedSkills(a);

/* Project Marketplace */
export const listMarketplaceListings = (a) => db.listMarketplaceListings(a);
export const createMarketplaceListing = (a) => db.createMarketplaceListing(a);
export const getMarketplaceListing = (a) => db.getMarketplaceListing(a);
export const deleteMarketplaceListing = (a) => db.deleteMarketplaceListing(a);
export const cloneListing = (a) => db.cloneListing(a);
export const toggleSavedListing = (a) => db.toggleSavedListing(a);
export const listSavedListings = (a) => db.listSavedListings(a);
export const applyToCollaborate = (a) => db.applyToCollaborate(a);
export const reviewListing = (a) => db.reviewListing(a);
export const listReviews = (a) => db.listReviews(a);
export const recordEngagement = (a) => db.recordEngagement(a);

/* Readiness + recruiter */
export const readinessInputsFor = (a) => db.readinessInputsFor(a);
export const recruiterCandidates = (a) => db.recruiterCandidates(a);
export const shortlistCandidate = (a) => db.shortlistCandidate(a);
export const githubPublicProof = (a) => db.githubPublicProof(a);

/* Networking / Referral OS */
export const upsertNetworkProfile = (a) => db.upsertNetworkProfile(a);
export const getNetworkProfile = (a) => db.getNetworkProfile(a);
export const listNetworkProfiles = (a) => db.listNetworkProfiles(a);
export const listReferralPosts = (a) => db.listReferralPosts(a);
export const createReferralPost = (a) => db.createReferralPost(a);
export const deleteReferralPost = (a) => db.deleteReferralPost(a);
export const reportReferralPost = (a) => db.reportReferralPost(a);
export const createReferralRequest = (a) => db.createReferralRequest(a);
export const countRecentReferralRequests = (a) => db.countRecentReferralRequests(a);
export const listShortlists = (a) => db.listShortlists(a);
