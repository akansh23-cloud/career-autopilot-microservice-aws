# jobs-service — build from monorepo root: docker build -f services/jobs-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/jobs-service ./services/jobs-service
RUN pnpm install --filter @career-autopilot/jobs-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4004
CMD ["node", "services/jobs-service/src/server.js"]
