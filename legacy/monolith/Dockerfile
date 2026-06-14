# legacy monolith — runs the original backend unchanged (npm, not pnpm:
# the monolith keeps its own package.json exactly as before the split).
# Build from monorepo root: docker build -f legacy/monolith/Dockerfile legacy/monolith
FROM node:20-alpine
WORKDIR /app
# Reproducible install: package-lock.json ships with the monolith, so use
# `npm ci` (exact lockfile, no resolution drift). Copy the lockfile first so
# this layer caches on dependency changes only. Does NOT touch monolith source.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
