# document-parser-worker — build from monorepo root: docker build -f workers/document-parser-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/document-parser-worker ./workers/document-parser-worker
RUN pnpm install --filter @career-autopilot/document-parser-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/document-parser-worker/src/index.js"]
