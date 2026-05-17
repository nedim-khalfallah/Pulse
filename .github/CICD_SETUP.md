# CI/CD Setup Guide

This document describes how to configure the GitHub Actions pipeline for the VetraGuard / Pulse stack.

## How the Pipeline Works

```
Push to main
    │
    ▼
[Stage 1] pytest          ← Blocks pipeline on test failure
    │
    ▼
[Stage 2] docker build    ← Builds 4 images, tagged with 8-char commit SHA
    │
    ▼
[Stage 3] ghcr.io push    ← Pushes SHA tag + latest (push events only, not PRs)
    │
    ▼
[Stage 4] SSH deploy      ← Skipped if DEPLOY_HOST secret is absent ✓
    │
    ▼
[Stage 5] Smoke tests     ← 3 HTTP assertions against the live stack
    │ (fails)
    ▼
[Stage 6] Rollback        ← Re-deploys previous SHA tag, pipeline reports failure
```

## Required GitHub Secrets

Go to: **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**

| Secret | Required | Description |
|---|---|---|
| `DEPLOY_SSH_KEY` | Optional (for VM deploy) | Private SSH key. Generate with: `ssh-keygen -t ed25519 -C "github-actions"`. Paste the **private** key here; add the public key to `~/.ssh/authorized_keys` on the server. |
| `DEPLOY_HOST` | Optional (for VM deploy) | IP address or hostname of the deployment server. If this is absent, Stages 4–6 are automatically skipped. |
| `DEPLOY_USER` | Optional (for VM deploy) | SSH username on the deployment server (e.g. `ubuntu`, `pulse`). |
| `SERVER_DOMAIN` | Optional (for smoke tests) | Domain or IP for smoke test curl assertions (e.g. `localhost` or `pulse.example.com`). |

> **Note:** `GITHUB_TOKEN` is provided **automatically** by GitHub Actions — you don't need to create it.

## Current Setup (Local Development)

Since there is no VM yet, **Stages 1–3 will run** (test + build + push to GHCR) and **Stages 4–6 will be automatically skipped**.

You can still pull and run the images locally after they're pushed:
```bash
docker pull ghcr.io/khnediem/pulse-backend:latest
```

## Making Images Public (optional)

By default, packages on ghcr.io are private. To make them public:
1. Go to: `github.com/KhNediem` → **Packages** tab
2. Click on a package → **Package settings**
3. Scroll to **Danger Zone** → **Change visibility** → Public

## Running the Stack Locally Without CI/CD

```bash
# 1. Generate the self-signed TLS cert (first time only)
.\scripts\generate-self-signed-cert.ps1

# 2. Start the full stack
docker compose up -d --build

# 3. Check all containers are running
docker compose ps

# 4. Verify health
curl -k https://localhost/api/v1/health
```
