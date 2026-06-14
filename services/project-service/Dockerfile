# project-service — build from monorepo root: docker build -f services/project-service/Dockerfile .
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY services/project-service ./services/project-service
RUN pnpm install --filter @career-autopilot/project-service... --prod --no-frozen-lockfile
ENV NODE_ENV=production
EXPOSE 4006
CMD ["node", "services/project-service/src/server.js"]
