# tracker-service — build from monorepo root: docker build -f services/tracker-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/tracker-service ./services/tracker-service
RUN pnpm install --filter @career-autopilot/tracker-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4005
CMD ["node", "services/tracker-service/src/server.js"]
