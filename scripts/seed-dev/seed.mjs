#!/usr/bin/env node
/* Dev seed: with ALLOW_DEV_LOGIN=1 the app needs NO seed data — the dev-login
   flow creates a user on first use, and every feature works from an empty DB
   (the monolith was built local-first). This script just verifies Mongo is
   reachable and prints the collections, so `pnpm seed:dev` is a useful
   environment sanity check rather than a data writer. */
import { db } from '@career-autopilot/legacy-compat';

if (!db.dbEnabled()) {
  console.log('MONGODB_URI not set — nothing to seed; the app runs in local-first degraded mode.');
  process.exit(0);
}
await db.connectDB();
const m = db.mongooseInstance?.();
const collections = await m.connection.db.listCollections().toArray();
console.log('Mongo reachable. Collections:', collections.map((c) => c.name).sort().join(', ') || '(none yet)');
process.exit(0);
