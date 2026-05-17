# =============================================================
# Pulse Superadmin Dashboard — Next.js 16 (React 19)
# Multi-stage build: deps → build → production
# Build context: dashboard-superadmin/
# =============================================================

# ── Stage 1: Install dependencies ─────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

COPY package*.json ./
RUN npm ci

# ── Stage 2: Build the Next.js app ────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
# Enable basePath=/superadmin for Nginx routing (local dev leaves this unset)
ARG DEPLOY_MODE=docker
ENV DEPLOY_MODE=$DEPLOY_MODE

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_API_URL=https://localhost
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build

# ── Stage 3: Production image ─────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3002

# Create a dedicated non-root user
RUN addgroup --system --gid 1001 pulse \
 && adduser  --system --uid 1001 --ingroup pulse pulse

# Copy the standalone server output
COPY --from=builder --chown=pulse:pulse /app/.next/standalone ./
COPY --from=builder --chown=pulse:pulse /app/.next/static     ./.next/static
COPY --from=builder --chown=pulse:pulse /app/public           ./public

USER pulse

EXPOSE 3002

CMD ["node", "server.js"]
