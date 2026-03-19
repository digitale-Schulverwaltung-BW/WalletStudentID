# Stage 1: install all dependencies (cached until package-lock.json changes)
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY admin/package.json ./admin/
RUN npm ci

# Stage 2: build server + admin SPA
FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/admin/node_modules ./admin/node_modules
COPY . .
RUN npm run build:all

# Stage 3: production image (no dev deps, no source)
# Admin SPA is pre-built to dist/admin/ — strip workspaces so npm
# only installs the server's production dependencies.
FROM node:24-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN node -e "const p=JSON.parse(require('fs').readFileSync('package.json'));delete p.workspaces;require('fs').writeFileSync('package.json',JSON.stringify(p))" \
    && npm install --omit=dev \
    && npm cache clean --force
COPY --from=build /app/dist ./dist
# Copy WWDR cert and other runtime assets.
# tsup bundles src/routes/v1/ with __dirname relative paths resolving to /app/assets/
COPY src/assets/ ./assets/
EXPOSE 3000
CMD ["node", "dist/server.js"]
