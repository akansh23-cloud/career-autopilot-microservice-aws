# project-package-worker — build from monorepo root: docker build -f workers/project-package-worker/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY workers/project-package-worker ./workers/project-package-worker
RUN pnpm install --filter @career-autopilot/project-package-worker... --prod --no-frozen-lockfile
ENV NODE_ENV=production
CMD ["node", "workers/project-package-worker/src/index.js"]
