# career-intelligence-service — build from monorepo root: docker build -f services/career-intelligence-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/career-intelligence-service ./services/career-intelligence-service
RUN pnpm install --filter @career-autopilot/career-intelligence-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4009
CMD ["node", "services/career-intelligence-service/src/server.js"]
