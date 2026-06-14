# billing-service — build from monorepo root: docker build -f services/billing-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/billing-service ./services/billing-service
RUN pnpm install --filter @career-autopilot/billing-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4012
CMD ["node", "services/billing-service/src/server.js"]
