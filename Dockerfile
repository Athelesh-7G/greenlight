# syntax=docker/dockerfile:1
# Greenlight: single container, single Node process (PLAN 7.4 deployment contract).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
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
