# job-verification-worker — build from monorepo root: docker build -f workers/job-verification-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/job-verification-worker ./workers/job-verification-worker
RUN pnpm install --filter @career-autopilot/job-verification-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/job-verification-worker/src/index.js"]
