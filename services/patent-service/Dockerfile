# patent-service — build from monorepo root: docker build -f services/patent-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/patent-service ./services/patent-service
RUN pnpm install --filter @career-autopilot/patent-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4008
CMD ["node", "services/patent-service/src/server.js"]
