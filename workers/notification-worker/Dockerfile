# notification-worker — build from monorepo root: docker build -f workers/notification-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/notification-service ./services/notification-service
COPY workers/notification-worker ./workers/notification-worker
RUN pnpm install --filter @career-autopilot/notification-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/notification-worker/src/index.js"]
