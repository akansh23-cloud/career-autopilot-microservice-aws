# job-refresh-worker — build from monorepo root: docker build -f workers/job-refresh-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/job-refresh-worker ./workers/job-refresh-worker
RUN pnpm install --filter @career-autopilot/job-refresh-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/job-refresh-worker/src/index.js"]
