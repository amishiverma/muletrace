# MuleTrace India

**Real-time coordinated mule network & peel-chain forensic workbench.**

[Live Demo](https://muletrace-one.vercel.app) · [Technical Documentation](./DOCUMENTATION.md) · [PDF Reference](./DOCUMENTATION.pdf)

---

## Overview

MuleTrace India tackles layered UPI/IMPS/NEFT mule rings, rapid pass-through transfers, and crypto peel-chains that move illicit funds faster than manual reviews can trace. It combines explainable network detection with Project RedString OSINT–blockchain correlation so analysts can inspect risk signals, replay fund flows, simulate live attacks, and export case evidence in one interactive workbench.

## Key Features

- **Multi-Pattern Fraud Detection:** Detects shared device clusters, rapid pass-through, fan-out splitting, fan-in aggregation, and volume spikes across 5 synthetic scenarios.
- **Explainable Alerts vs Cleared Queue:** Shows plain-language risk reasons and supporting metrics alongside explicit rationales for cleared legitimate accounts.
- **Time-Replay & Money Trail Tracer:** Animates chronological transfers on an interactive graph and highlights multi-hop downstream paths in cyan.
- **Live TX Sandbox & What-If Lab:** Inject custom transfers, run 1-click attack playbooks, upload CSV/JSON graphs, and tune risk thresholds with live Precision/Recall metrics.
- **Analyst Verdicts & Case Exports:** Freeze/escalate or mark false positives, generate Markdown case summaries, and export subgraphs as JSON or GraphML.
- **Peel-Chain OSINT & `/hacker` Simulator:** Correlates flagged OSINT intercepts with NetworkX peel-chains and triggers live war-room breach alerts.

## Architecture at a Glance

```mermaid
flowchart LR
    UI["React 19 + Vite UI"] -->|"REST /api/v1/*"| API["FastAPI Backend"]
    HK["Adversary Console (/hacker)"] -->|"POST /attack/launch"| API
    API --> MULE["MuleTrace Engine"]
    API --> OSINT["OSINT & Peel-Chain Engine"]
    MULE --> OUT["Metrics, Case Reports & Exports"]
    OSINT --> OUT
```

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 3, Framer Motion
- **Backend:** Python 3.9+, FastAPI, Uvicorn, Pydantic, NetworkX, Pandas, HTTPX
- **Visualization & Tools:** React Flow (`@xyflow/react`), GSAP, Lenis, OGL, Lucide React, `@number-flow/react`, Sharp, ESLint

## Quick Start

```bash
# 1. Backend (runs on http://127.0.0.1:8000 · docs at /docs)
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload

# 2. Frontend (runs on http://127.0.0.1:5173 · simulator at /hacker)
cd frontend && npm ci && npm run dev -- --host 127.0.0.1 --port 5173
```

For production deployments (e.g., Vercel → Render), set `VITE_API_URL` to your deployed backend base URL without a trailing slash.

## Documentation & Disclaimer

See **[DOCUMENTATION.md](./DOCUMENTATION.md)** (or **[DOCUMENTATION.pdf](./DOCUMENTATION.pdf)**) for full architecture diagrams, sequence flows, scoring weights, and API endpoint specs.

*Disclaimer: Uses 100% synthetic/mock data; alerts highlight potential risk for human analyst review and are not proof of wrongdoing.*
