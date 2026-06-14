# profile-service — build from monorepo root: docker build -f services/profile-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/profile-service ./services/profile-service
RUN pnpm install --filter @career-autopilot/profile-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4002
CMD ["node", "services/profile-service/src/server.js"]
