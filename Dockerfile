FROM node:20-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@9

# ── Dependencies ──────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/shared/package.json   ./packages/shared/
COPY packages/server/package.json   ./packages/server/
COPY packages/renderer/package.json ./packages/renderer/
RUN pnpm install --frozen-lockfile --prod=false

# ── Build shared ──────────────────────────────────────────────────────────────
FROM deps AS build-shared
COPY tsconfig.base.json ./
COPY packages/shared    ./packages/shared/
RUN pnpm --filter @tradebook/shared typecheck

# ── Build server ──────────────────────────────────────────────────────────────
FROM build-shared AS build-server
COPY packages/server ./packages/server/
RUN pnpm --filter @tradebook/server build

# ── Build renderer ────────────────────────────────────────────────────────────
FROM build-shared AS build-renderer
COPY packages/renderer ./packages/renderer/
RUN pnpm --filter @tradebook/renderer build

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app
RUN npm install -g pnpm@9

COPY --from=build-server   /app/packages/server/dist        ./packages/server/dist
COPY --from=build-renderer /app/packages/server/public      ./packages/server/public
COPY packages/server/package.json ./packages/server/

# Install only production dependencies for server
WORKDIR /app/packages/server
RUN pnpm install --prod

WORKDIR /app
RUN addgroup -S tradebook && adduser -S tradebook -G tradebook \
  && chown -R tradebook:tradebook /app
USER tradebook

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "packages/server/dist/index.js"]
