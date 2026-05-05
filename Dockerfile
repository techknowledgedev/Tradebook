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
COPY packages/server    ./packages/server/
COPY packages/renderer  ./packages/renderer/
RUN pnpm install --frozen-lockfile --prod=false
RUN pnpm --filter @tradebook/shared typecheck

# ── Build server ──────────────────────────────────────────────────────────────
FROM build-shared AS build-server
RUN pnpm --filter @tradebook/server build

# ── Build renderer ────────────────────────────────────────────────────────────
FROM build-shared AS build-renderer
RUN pnpm --filter @tradebook/renderer build

# ── Production image ──────────────────────────────────────────────────────────
FROM build-shared AS production
WORKDIR /app

COPY --from=build-server   /app/packages/server/dist   ./packages/server/dist
COPY --from=build-renderer /app/packages/server/public ./packages/server/public

RUN addgroup -S tradebook && adduser -S tradebook -G tradebook \
  && chown -R tradebook:tradebook /app
USER tradebook

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["pnpm", "--filter", "@tradebook/server", "exec", "tsx", "src/index.ts"]
