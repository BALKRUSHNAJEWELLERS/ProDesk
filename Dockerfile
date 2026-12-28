# Three images from one file:
#   app     the web server: website, PWA, API and background jobs (small, runs without root rights)
#   tools   migrations, the starting catalogue, creating administrators, the launch check
#   backup  encrypted database backups to S3-compatible storage
# deploy/compose.yml builds and connects them.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
# The public address is written into canonical links and the sitemap while building
ARG APP_URL
ARG BUILD_VERSION
RUN test -n "$APP_URL" || (echo "Build with --build-arg APP_URL=https://your-domain" && exit 1)
COPY . .
RUN BUILD_STANDALONE=1 APP_URL="$APP_URL" ${BUILD_VERSION:+BUILD_VERSION="$BUILD_VERSION"} \
    DATABASE_URL=postgresql://build:build@localhost:5432/build SESSION_SECRET=only-used-while-building-not-a-secret-value \
    npm run build

FROM node:22-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]

FROM deps AS tools
ENV NODE_ENV=production
COPY scripts ./scripts
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && node prisma/catalogue.mjs"]

FROM postgres:18-bookworm AS backup
WORKDIR /app
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
COPY --from=deps /app/node_modules ./node_modules
COPY scripts ./scripts
COPY package.json ./
USER postgres
ENTRYPOINT []
CMD ["node", "scripts/backup.mjs", "daily"]
