# admin-ops-service — build from monorepo root: docker build -f services/admin-ops-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/admin-ops-service ./services/admin-ops-service
RUN pnpm install --filter @career-autopilot/admin-ops-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4014
CMD ["node", "services/admin-ops-service/src/server.js"]
