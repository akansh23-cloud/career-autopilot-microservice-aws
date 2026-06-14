# ai-worker — build from monorepo root: docker build -f workers/ai-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/ai-worker ./workers/ai-worker
RUN pnpm install --filter @career-autopilot/ai-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/ai-worker/src/index.js"]
