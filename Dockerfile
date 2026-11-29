# syntax=docker/dockerfile:1
# Greenlight: single container, single Node process (PLAN 7.4 deployment contract).

# B6b build hardening: the only network dependency is the npm registry (every package in package-lock.json resolves
# from registry.npmjs.org). npm retries each fetch 5 times (10 s .. 120 s back-off) and the whole install is retried
# at most 3 times, so one transient registry or network error does not fail the build. No audit, fund or update
# checks (they are extra network calls the build does not need).
FROM node:24-alpine AS base
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=10000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000 \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
# Dev dependencies for the client build. esbuild (via Vite) has the only install script; it runs here, not at runtime.
RUN for i in 1 2 3; do \
      npm ci --prefer-offline=false --no-audit --no-fund && exit 0; \
      echo "npm ci failed (attempt $i of 3)" >&2; [ "$i" -lt 3 ] && sleep $((i * 10)); \
    done; exit 1

FROM deps AS build
COPY . .
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data
COPY package.json package-lock.json ./
# Production dependencies only: none has an install script or a native build step, so scripts are not run at all.
RUN for i in 1 2 3; do \
      npm ci --omit=dev --ignore-scripts --prefer-offline=false --no-audit --no-fund && npm cache clean --force && exit 0; \
      echo "npm ci --omit=dev failed (attempt $i of 3)" >&2; [ "$i" -lt 3 ] && sleep $((i * 10)); \
    done; exit 1
COPY server ./server
COPY src ./src
COPY config ./config
COPY scripts/usage.ts ./scripts/usage.ts
# Sample mode: scenarios, recorded TEXT fixtures and the maintainer's own clips. samples/recorded-audio/ (Bulbul
# output, gitignored, docs/ASSETS.md) is in the image only if it exists in the build context (a local or hosted
# build); a fresh clone has none and the app then shows the Hindi text instead of playing it.
COPY samples ./samples
COPY --from=build /app/client/dist ./client/dist
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Node 24 runs the TypeScript server directly (type stripping); no server build step.
CMD ["node", "server/index.ts"]
