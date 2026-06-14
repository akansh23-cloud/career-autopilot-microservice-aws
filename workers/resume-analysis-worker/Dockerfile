# resume-analysis-worker — build from monorepo root: docker build -f workers/resume-analysis-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/resume-analysis-worker ./workers/resume-analysis-worker
RUN pnpm install --filter @career-autopilot/resume-analysis-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/resume-analysis-worker/src/index.js"]
