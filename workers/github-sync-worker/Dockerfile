# github-sync-worker — build from monorepo root: docker build -f workers/github-sync-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/github-sync-worker ./workers/github-sync-worker
RUN pnpm install --filter @career-autopilot/github-sync-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/github-sync-worker/src/index.js"]
