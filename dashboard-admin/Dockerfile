# =============================================================
# Pulse Admin Dashboard — Next.js 16 (React 19)
# Multi-stage build: deps → build → production
# Build context: dashboard-admin/app-src/
# =============================================================

# ── Stage 1: Install dependencies ─────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

COPY package*.json ./
RUN npm ci

# ── Stage 2: Build the Next.js app ────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

# Next.js collects anonymous telemetry — disable it
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Accept API URL at build time so it gets baked into the Next.js bundle
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build

# ── Stage 3: Production image ─────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000

# Create a dedicated non-root user
RUN addgroup --system --gid 1001 pulse \
 && adduser  --system --uid 1001 --ingroup pulse pulse

# Copy the standalone server output (output: 'standalone' in next.config.ts)
COPY --from=builder --chown=pulse:pulse /app/.next/standalone ./
COPY --from=builder --chown=pulse:pulse /app/.next/static     ./.next/static
COPY --from=builder --chown=pulse:pulse /app/public           ./public

USER pulse

EXPOSE 3000

CMD ["node", "server.js"]
