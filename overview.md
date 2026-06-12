# Pulse (Code Name: VetraGuard / Antigravity) - Project Overview

> **Notice to AI Agents:** Read this overview to understand the system context, architecture, and file structure before attempting to debug, modify, or add features to the project.

## 1. Project Context
**Pulse** is a human-centric, hybrid, distributed Intrusion Detection System (IDS) specifically designed for Small and Medium Enterprises (SMEs). Developed by MediteraSec under the Tunisian pre-label Startup Act, it aims to make cybersecurity accessible, actionable, and free from overwhelming noise.

## 2. High-Level Architecture
Pulse utilizes a distributed and modular architecture combining rule-based heuristics and machine learning (XGBoost anomaly detection):

1. **Sensors (C++)**:
   - **Host Sensor**: Monitors OS-level telemetry (processes, files, connections) on Windows environments.
   - **Network Sensor**: Performs deep packet inspection and network traffic analysis.
2. **Central Detection Engine (Python)**:
   - Ingests telemetry via **MQTT (Mosquitto)**.
   - Applies domain-specific pipelines (Host and Network) with rule-based checks and machine-learning models.
   - Features Geo-IP enrichment, AlienVault OTX Threat Intelligence, and Sigma Rule synchronization.
3. **Backend API (Python/Node.js)**:
   - Serves as the central API for the dashboard, handling authentication, alert retrieval, and sensor management.
4. **Dashboards (React & TailwindCSS)**:
   - **Admin Dashboard**: For clients/security analysts to view alerts, system health, and sensors.
   - **Super Admin Dashboard**: For multi-tenant management, user provisioning, and approving/syncing Sigma rules.
5. **Database**:
   - **PostgreSQL** with TimescaleDB extension for persistent storage of telemetry, events, and audit logs.

## 3. Directory Structure Guide
Understanding the root directory is crucial for navigating the codebase:

```text
VetraGuard/
├── dashboard-admin/       # (Next.js) Security Analyst UI for SME clients.
├── dashboard-superadmin/  # (Next.js) Multi-tenant SaaS management UI.
├── backend/               # (NestJS) REST API handling dashboard, billing, and agents.
├── database/              # PostgreSQL schema definitions and migration scripts.
├── detection-engine/      # (Python) Core logic for threat analysis, ML models, and event correlation.
├── pulse-agent/           # (C++) Windows host monitoring agent.
├── pulse-setup-wizard/    # (C# WPF) Easy installation wizard for sensors.
├── pulse-tray/            # (C# WinForms) Windows System Tray application for local alerts.
├── pulse-uninstaller/     # (C#) Clean uninstaller for local agent service & decoys.
├── pulse-installer/       # Inno Setup installer packaging files.
├── pulse-updater/         # (C#) Automatic update manager for Pulse Agent.
├── mosquitto/             # MQTT Broker configuration.
├── nginx/                 # Reverse proxy and TLS routing configuration.
├── scripts/               # Utility scripts for starting services and building.
├── report/                # Capstone report PDFs and academic documentation.
├── docs/                  # Additional technical documentation.
├── .agent/                # AI agent specific configuration and workflows.
└── docker-compose.yml     # Container topology for deployment (Pulse-net).
```

## 4. Key Design Philosophies
- **Human-Centered Security**: Prioritize clarity over cleverness. Use specific brand colors (Mint, Sage, Teal, Navy) and typography (DM Serif Display, Neue Haas Grotesk) to present a calm, non-intimidating interface.
- **Explainability**: Every generated alert must be understandable, providing context (e.g., Geo-IP, OTX context) so non-experts can make informed decisions.
- **CI/CD & Deployment**: The project is heavily dockerized for rapid deployment using Docker Compose, automated via GitHub Actions, and uses Nginx for inbound routing.

## 5. Recent System Enhancements
When working on detection logic or workflows, be aware of recent integrations:
- **Geo-IP Contextual Enrichment**: Adds location data to network alerts.
- **AlienVault OTX**: Threat intelligence feeds are integrated for IOC matching.
- **Sigma Rule Sync**: A workflow in the Super Admin dashboard to review, approve, and sync Sigma rules dynamically.
