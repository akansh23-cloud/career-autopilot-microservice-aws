# prior-art-worker — build from monorepo root: docker build -f workers/prior-art-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/prior-art-worker ./workers/prior-art-worker
RUN pnpm install --filter @career-autopilot/prior-art-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/prior-art-worker/src/index.js"]
