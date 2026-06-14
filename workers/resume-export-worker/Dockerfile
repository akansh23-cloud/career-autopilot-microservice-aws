# resume-export-worker — build from monorepo root: docker build -f workers/resume-export-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/resume-export-worker ./workers/resume-export-worker
RUN pnpm install --filter @career-autopilot/resume-export-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/resume-export-worker/src/index.js"]
