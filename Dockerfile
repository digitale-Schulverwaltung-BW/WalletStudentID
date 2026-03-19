# Stage 1: install all dependencies (cached until package-lock.json changes)
FROM node:24-slim AS deps
WORKDIR /app
COPY package*.json ./
COPY admin/package.json ./admin/
RUN npm ci

# Stage 2: build server + admin SPA
FROM node:24-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/admin/node_modules ./admin/node_modules
COPY . .
RUN npm run build:all

# Stage 3: production image (no source)
# node_modules are copied from deps rather than re-installed to avoid
# npm concurrency issues with BuildKit parallel stage execution.
FROM node:24-slim AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Copy WWDR cert and other runtime assets.
# tsup bundles src/routes/v1/ with __dirname relative paths resolving to /app/
COPY src/assets/ ./assets/
# Migration SQL files for auto-migrate on startup (resolves to /app/db/migrations/)
COPY src/db/migrations/ ./db/migrations/
EXPOSE 3000
CMD ["node", "dist/server.js"]
