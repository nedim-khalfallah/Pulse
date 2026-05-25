# =============================================================
# Pulse Backend — NestJS API
# Multi-stage build: deps → prod-deps → builder → production
# =============================================================

# ── Stage 1: Install ALL dependencies (including devDeps for build) ──
FROM node:20-alpine AS deps
WORKDIR /app

COPY package*.json ./
RUN npm ci --include=dev

# ── Stage 2: Production-only dependencies ─────────────────────────────
FROM node:20-alpine AS prod-deps
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# ── Stage 3: Build the TypeScript source ──────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npm run build

# ── Stage 4: Production image ─────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

# Create a dedicated non-root user (principle of least privilege)
RUN addgroup --system --gid 1001 pulse \
 && adduser  --system --uid 1001 --ingroup pulse pulse

# Copy only the compiled output and production-only node_modules
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder   /app/dist         ./dist
COPY --from=builder   /app/package.json ./package.json

# Pre-create directories the backend writes to at runtime
RUN mkdir -p /app/reports /app/logs /app/data/threat-intel \
 && chown -R pulse:pulse /app/reports /app/logs /app/data


# Drop to non-root
USER pulse

EXPOSE 3001

CMD ["node", "dist/main.js"]
