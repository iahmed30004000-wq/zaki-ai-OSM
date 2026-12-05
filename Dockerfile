# Production Dockerfile for Zaki AI CRM (Next.js standalone + Prisma PostgreSQL)

# Pinned to Alpine 3.22: the floating `node:24-alpine` moved to a newer Alpine without `postgresql16-client`, so the runner stage's
# `apk add` failed (the deploy of main 50dfa56). Move this pin only together with the postgres client version below.
FROM node:24-alpine3.22 AS base

# ========================================
# Dependencies
# ========================================

FROM base AS deps

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

COPY package.json package-lock.json ./

# Copy Prisma schema BEFORE npm ci because the postinstall hook runs `prisma generate`
COPY prisma ./prisma

RUN npm ci

# ========================================
# Builder
# ========================================

FROM base AS builder

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV JWT_SECRET=build-time-placeholder-secret-value
# `next build` type-checks the whole project, which outgrew Node's default
# heap (about 4.1 GB). A ceiling for the build only: the runner stage below
# starts from `base` and does not inherit it.
ENV NODE_OPTIONS=--max-old-space-size=6144

# ONE ID PER BUILD, read by `deploymentId` in next.config.ts. A tab still
# running the build before a deploy sees a different id on its next press
# and reloads the whole page, instead of asking for files the new build no
# longer has. Coolify passes the commit as SOURCE_COMMIT when it is asked
# to; when it is not, the build's own time is just as unique. Declared
# here, in the builder alone, so the dependency layer above stays cached.
ARG SOURCE_COMMIT

# prisma generate + next build (via package.json build script)
RUN NEXT_DEPLOYMENT_ID="${SOURCE_COMMIT:-build-$(date +%s)}" npm run build

# ========================================
# Production Runner
# ========================================

FROM base AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# `postgresql16-client` is here for the DAILY BACKUP, and it is not optional.
# The scheduled `daily-backup` job shells out to `pg_dump`, and without this
# line the job fails on the first night in production with «command not
# found» — a backup system that has never existed while reporting an error
# nobody reads until the day it is needed. The version matches the
# `postgres:16-alpine` in docker-compose.yml: a client older than the server
# refuses to dump it.
RUN apk add --no-cache libc6-compat openssl postgresql16-client

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy static/public assets
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy the standalone server FIRST (it contains its own trimmed node_modules)
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

# Copy Prisma schema + migrations for `migrate deploy` at container start
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma

# Copy the FULL node_modules (superset of standalone's) so the prisma CLI
# is available for migrations. Copied AFTER standalone on purpose.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

# The scheduler worker runs from source with tsx (see docker-entrypoint.sh).
# Without these three the image could serve pages but never run a job:
# nothing released held orders, synced couriers, delivered webhooks or sent
# a conversion to Meta, and the jobs screen could only ever show them late.
COPY --from=builder --chown=nextjs:nodejs /app/src ./src
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/tsconfig.json ./tsconfig.json

# The two folders the app writes to, owned by the user that runs it:
# uploads (product, landing and font files, payment proofs) and backups
# (`daily-backup` writes `./backups`). /app itself is root's — WORKDIR made
# it — so without the second folder here the nightly job's mkdir fails with
# «permission denied» every night. Each needs a persistent volume in Coolify,
# or a deploy deletes what it holds.
RUN mkdir -p /app/uploads /app/backups && chown -R nextjs:nodejs /app/uploads /app/backups

# Copy entrypoint
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

USER nextjs

EXPOSE 3000

# ── WHETHER THIS CONTAINER IS READY TO BE SENT TRAFFIC ──
#
# What stood here was `CMD wget …/login`, indented, with no HEALTHCHECK
# keyword in front of it. Docker does not read that as a health probe at
# all: it reads it as the container's default COMMAND, and because an
# ENTRYPOINT is set below, the words become ARGUMENTS to the entrypoint
# script — which ends in `exec node server.js` and never looks at "$@". So
# the line ran nothing, probed nothing, and `docker inspect` reported this
# image as having no health check from the day it was written.
#
# The consequence is not the whole of the deploy outage — the site goes
# down in the MIDDLE of the build, minutes before any container is
# swapped — but it is the reason nothing can be done about the swap: an
# orchestrator with no readiness signal can only stop the old container
# and start the new one, and it cannot wait for «ready» because it was
# never told what ready means.
#
# `/api/health/live` is the route written for this (src/app/api/health/live/
# route.ts): no session, nothing read, nothing interpolated into the body. It
# answers 200 while the PROCESS can answer, and nothing else — not the
# database, not the worker. The container's check asks «should this process
# be restarted or pulled from rotation?», and a slow or briefly unreachable
# database is not a reason for either: three slow answers in a row turned a
# database that was merely slow into a website that was down. The database
# question has its own door, `/api/health` (503 when the database is
# unreachable), which the uptime monitor and Coolify's own health-check
# setting (docs/ops/DEPLOY.md) ask from outside. A late worker likewise
# stays out of both: restarting the website does not fix the worker.
#
# --start-period=120s: the entrypoint runs `prisma migrate deploy` before
#   the server listens, and on a server that is also building an image that
#   is the slowest part of the start. Nothing inside this window counts as
#   a failure.
# --interval=30s: one in-memory answer every 30 seconds, no query.
# --timeout=10s, --retries=6 (18/11, the owner's choice; was 5s × 3): a
#   hang — an exhausted pool, a long query — can keep the process from
#   answering for a slow minute, and with 5 s × 3 that minute was enough to
#   mark the container «unhealthy», so a slow site was shown as a dead one.
#   A slow minute is not a dead process: now it takes six misses in a row,
#   6 × 30 s ≈ three minutes of failed probes, before «unhealthy».
#   Coolify's own health-check setting must say the same numbers
#   (docs/ops/DEPLOY.md §٣).
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=6 CMD wget -qO- http://127.0.0.1:3000/api/health/live >/dev/null 2>&1 || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
