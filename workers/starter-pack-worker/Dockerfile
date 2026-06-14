# starter-pack-worker — build from monorepo root: docker build -f workers/starter-pack-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/starter-pack-worker ./workers/starter-pack-worker
RUN pnpm install --filter @career-autopilot/starter-pack-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/starter-pack-worker/src/index.js"]
