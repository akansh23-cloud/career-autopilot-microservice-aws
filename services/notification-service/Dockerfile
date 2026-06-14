# notification-service — build from monorepo root: docker build -f services/notification-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/notification-service ./services/notification-service
RUN pnpm install --filter @career-autopilot/notification-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4015
CMD ["node", "services/notification-service/src/server.js"]
