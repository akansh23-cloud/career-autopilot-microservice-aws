#!/usr/bin/env node
/* Copies apps/web/dist → legacy/monolith/dist so the monolith can still run
   STANDALONE (node legacy/monolith/server.js serves the SPA itself), exactly
   as it did before the split. Run after `pnpm build:web`. The normal serving
   path is the BFF; this sync exists purely as a rollback/standalone option. */
import { cpSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'apps/web/dist');
const dest = path.join(root, 'legacy/monolith/dist');

if (!existsSync(src)) {
  console.error('apps/web/dist not found — run `pnpm build:web` first.');
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
console.log(`Synced ${src} → ${dest}`);
