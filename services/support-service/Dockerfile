# support-service — build from monorepo root: docker build -f services/support-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/support-service ./services/support-service
RUN pnpm install --filter @career-autopilot/support-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4013
CMD ["node", "services/support-service/src/server.js"]
