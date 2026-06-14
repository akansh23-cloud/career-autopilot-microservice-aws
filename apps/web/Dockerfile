# web — builds the Vite SPA; the BFF serves the resulting dist/ same-origin.
# Build from monorepo root: docker build -f apps/web/Dockerfile .
FROM node:20-alpine AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm install --filter @career-autopilot/web... --no-frozen-lockfile
RUN pnpm --filter @career-autopilot/web build

# Artifact-only stage: compose mounts /app/apps/web/dist into the BFF.
FROM alpine:3.20
COPY --from=build /app/apps/web/dist /dist
CMD ["sh", "-c", "echo 'web dist built at /dist' && sleep infinity"]
