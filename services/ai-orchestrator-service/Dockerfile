# ai-orchestrator-service — build from monorepo root: docker build -f services/ai-orchestrator-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/ai-orchestrator-service ./services/ai-orchestrator-service
RUN pnpm install --filter @career-autopilot/ai-orchestrator-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4016
CMD ["node", "services/ai-orchestrator-service/src/server.js"]
