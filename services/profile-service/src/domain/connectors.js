/* Connector capability probe — env-only check, duplicated verbatim from the
   monolith's oauthEnabled() (server.js ~line 1192). Profile-service needs it
   only for the read-only `oauth` block in /profile/career; the actual OAuth
   flows live in auth-service. Reading shared env vars is not a cross-service
   source import. */
const providers = {
  linkedin: { clientId: process.env.LINKEDIN_CLIENT_ID, clientSecret: process.env.LINKEDIN_CLIENT_SECRET },
  indeed: { clientId: process.env.INDEED_CLIENT_ID, clientSecret: process.env.INDEED_CLIENT_SECRET },
};

export function oauthEnabled(p) {
  return !!(providers[p] && providers[p].clientId && providers[p].clientSecret
    && !/^paste-/i.test(String(providers[p].clientId))
    && !/^paste-/i.test(String(providers[p].clientSecret)));
}
