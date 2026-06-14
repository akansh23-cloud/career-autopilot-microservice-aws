# bff — node:http gateway that ALSO serves the built SPA same-origin.
#
# Multi-stage build (self-contained — no volume mount required in production):
#   • stage `web-build` compiles the Vite SPA inside the workspace, exactly like
#     apps/web/Dockerfile, producing /app/apps/web/dist.
#   • the runtime stage copies the BFF source AND bakes the built dist into the
#     image at /app/apps/web/dist — the path the gateway resolves by default
#     (server.js: path.resolve(__dirname, '../../web/dist')). This makes the
#     BFF image serve the frontend in Kubernetes with NO bind mount / PVC.
#
# Build from the monorepo root:  docker build -f apps/bff/Dockerfile .

# ---- stage 1: build the SPA -------------------------------------------------
FROM node:20-alpine AS web-build
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json turbo.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm install --filter @career-autopilot/web... --no-frozen-lockfile
RUN pnpm --filter @career-autopilot/web build

# ---- stage 2: lean runtime (zero-dependency gateway + baked-in dist) --------
FROM node:20-alpine
WORKDIR /app
# The BFF itself has no runtime dependencies (pure node:http), so no install.
COPY apps/bff ./apps/bff
# Bake the compiled SPA so the image is self-sufficient in production.
COPY --from=web-build /app/apps/web/dist ./apps/web/dist
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "apps/bff/src/server.js"]
