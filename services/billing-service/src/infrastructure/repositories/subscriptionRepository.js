/* TEMPORARY ADAPTER (strangler): whitelists the subscription / access
   functions billing-service owns from @career-autopilot/legacy-compat.
   Same persistence as the monolith. Replace with service-owned models in
   Phase 6. */
import { subscriptions as subs, access } from '@career-autopilot/legacy-compat';

export const getSubscription = (user) => subs.getSubscription(user);
export const saveSubscription = (user, data) => subs.saveSubscription(user, data);
export const recordOrder = (user, order) => subs.recordOrder(user, order);

export const isAdminEmail = (email) => access.isAdminEmail(email);
export const getUserRole = (email, planId) => access.getUserRole(email, planId);
export const effectivePlan = (role, planId) => access.effectivePlan(role, planId);
export const limitsForRole = (role, planId) => access.limitsForRole(role, planId);
export const featuresForRole = (role, planId) => access.featuresForRole(role, planId);
