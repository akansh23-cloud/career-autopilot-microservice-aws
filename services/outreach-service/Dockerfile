# outreach-service — build from monorepo root: docker build -f services/outreach-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/outreach-service ./services/outreach-service
RUN pnpm install --filter @career-autopilot/outreach-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4010
CMD ["node", "services/outreach-service/src/server.js"]
