# Antigravity — Project Overview

## 1. Introduction

**Antigravity** is a human‑centric Intrusion Detection and Prevention System (IDPS) designed primarily for **SMEs, startups, and enterprise IT teams**. The project focuses on providing **clear, calm, and actionable cybersecurity insights** without overwhelming users with low‑level technical noise.

Antigravity emphasizes:

* Clarity over cleverness
* Trust in AI‑assisted detection
* Visibility without intimidation
* Scalability for real‑world environments

The system combines **host‑based telemetry**, **network‑level observations**, and **machine‑learning‑driven detection** into a unified platform accessible through a modern security dashboard.

---

## 2. Problem Statement

Small and medium‑sized organizations face increasing cyber threats but lack:

* Dedicated security teams
* Time to analyze raw logs
* Expertise to interpret complex IDS alerts

Traditional IDS/IPS solutions are often:

* Too noisy (high false positives)
* Too technical
* Difficult to deploy and maintain

Antigravity addresses this gap by delivering **context‑aware detection** and **human‑readable explanations**, enabling faster and more confident security decisions.

---

## 3. Project Objectives

The main objectives of Antigravity are:

1. Detect suspicious or malicious activity across hosts and networks
2. Use machine learning to identify anomalies beyond rule‑based detection
3. Provide transparent explanations for alerts
4. Centralize security visibility in a single dashboard
5. Support incremental adoption (from basic monitoring to advanced analysis)

---

## 4. System Scope

### In Scope

* Host telemetry collection (processes, files, network connections)
* Network activity monitoring (metadata‑level)
* Central detection engine
* Alert generation and classification
* Security dashboard (web‑based)
* PostgreSQL‑based persistence layer

### Out of Scope (Initial Versions)

* Full automated response (hard blocking)
* Deep packet inspection at scale
* Consumer / individual usage

---

## 5. High‑Level Architecture

Antigravity follows a **distributed, modular architecture**:

1. **Sensors (Agents)**

   * Installed on hosts or network points
   * Collect telemetry and batch events
   * Send data securely to the backend

2. **Central Detection Engine**

   * Ingests telemetry
   * Applies detection logic:

     * Rule‑based checks
     * ML anomaly detection
   * Produces alerts with confidence and explanations

3. **Backend Services**

   * Alert management
   * Sensor management
   * User and role handling
   * API layer for the dashboard

4. **Dashboard**

   * Human‑centric visualization
   * Alert triage and explanation
   * System health monitoring

5. **Database (PostgreSQL)**

   * Persistent storage for events, alerts, sensors, users, and audit logs

---

## 6. Dashboard Structure Overview

The Antigravity dashboard is **dark‑mode first**, minimal, and structured around user intent.

### 6.1 Main Pages

* **Dashboard (Overview)**

  * Security status summary
  * Active alerts
  * Sensors health
  * Daily security digest

* **Alerts**

  * Alerts timeline
  * Alert details with explanations
  * Severity filtering and acknowledgment

* **Sensors**

  * Registered sensors list
  * Online/offline status
  * Configuration version tracking

* **System Logs**

  * Backend and sensor logs
  * Errors and warnings

* **Settings / Admin**

  * User management
  * Alert thresholds
  * Model and system configuration

---

## 7. Detection Philosophy

Antigravity does not aim to replace security experts, but to **augment human decision‑making**.

Key principles:

* Prefer fewer, higher‑quality alerts
* Always explain *why* something was flagged
* Separate advanced details from default views
* Allow feedback to improve detection quality

---

## 8. Target Users

### Primary Users

* SMEs
* Startups
* Enterprises

### Secondary Users

* IT Managers
* CTOs
* IT / Security Teams

### Not Targeted

* Individual consumers
* Non‑technical end users

---

## 9. Technology Stack (Indicative)

* **Sensors**: C++ / Python
* **Backend**: REST / Message‑based services
* **Detection**: Rule engine + ML models (e.g., anomaly detection)
* **Database**: PostgreSQL
* **Dashboard**: Web UI (dark mode, minimal)

---

## 10. Iterative Development Approach

The project is developed iteratively:

* Iteration 1: Core detection & basic dashboard
* Iteration 2: ML transparency & feedback loop
* Iteration 4: Scalability & performance
* Iteration 5: Hardening, evaluation, and deployment readiness

Each iteration validates both **functional requirements** and **quality attributes** such as usability, reliability, and security.

---

## 11. Conclusion

Antigravity aims to deliver **powerful cybersecurity capabilities** in a form that feels **calm, understandable, and trustworthy**. By combining distributed sensing, intelligent detection, and human‑centric design, the system enables organizations to regain control over their security posture without unnecessary complexity.
