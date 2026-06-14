# marketplace-service — build from monorepo root: docker build -f services/marketplace-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/marketplace-service ./services/marketplace-service
RUN pnpm install --filter @career-autopilot/marketplace-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4007
CMD ["node", "services/marketplace-service/src/server.js"]
