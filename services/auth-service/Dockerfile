# auth-service — built from the monorepo root context:
#   docker build -f services/auth-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/auth-service ./services/auth-service
RUN pnpm install --filter @career-autopilot/auth-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4001
CMD ["node", "services/auth-service/src/server.js"]
