# integrations-service — build from monorepo root: docker build -f services/integrations-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/integrations-service ./services/integrations-service
RUN pnpm install --filter @career-autopilot/integrations-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4011
CMD ["node", "services/integrations-service/src/server.js"]
