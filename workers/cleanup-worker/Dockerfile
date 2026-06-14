# cleanup-worker — build from monorepo root: docker build -f workers/cleanup-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/cleanup-worker ./workers/cleanup-worker
RUN pnpm install --filter @career-autopilot/cleanup-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/cleanup-worker/src/index.js"]
