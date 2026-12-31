# MuleTrace India

**Real-Time Coordinated Mule Network & Peel-Chain Forensic Workbench**

> Full technical architecture, Mermaid sequence/topology diagrams, scoring formulas, and API reference are available in [DOCUMENTATION.md](./DOCUMENTATION.md).

---

## Problem Statement

Coordinated mule accounts, layered UPI/IMPS/NEFT fraud rings, rapid pass-through transfers, and crypto peel-chains disperse illicit funds across dozens of hops in minutes. Fraud analysts are often forced to reconcile fragmented transaction logs, unlinked device/beneficiary records, dark-web/chat chatter, and opaque risk alerts manually—delaying intervention and increasing false positives against legitimate account holders.

## Solution Overview

**MuleTrace India** combines an explainable mule-network detection workbench with the **Project RedString** OSINT-to-blockchain correlation engine in one interactive full-stack application. Analysts can:

- **Detect** coordinated fraud patterns (shared device clusters, rapid pass-through, fan-out splitting, fan-in aggregation, shared beneficiary with recent KYC, and sudden volume spikes) across 5 deterministic synthetic scenarios or custom CSV/JSON uploads.
- **Explain** every alert in plain language alongside supporting context—and explicitly inspect **Cleared** legitimate accounts with rationales for why they were not flagged.
- **Trace** chronological fund flows via **Time-Replay** and multi-hop **Downstream Money Trail** highlighting.
- **Simulate & Tune** live attacks through the **Live TX Sandbox**, one-click playbooks, the **What-If Detection Lab**, and the **`/hacker` Adversary Exploit Console**.
- **Act & Export** with analyst verdicts (**Freeze / Escalate** or **Mark Safe (FP)**), live Precision/Recall/False-Alert metrics recalculation, auto-generated **Investigator Case Summary** reports, and **JSON / GraphML** subgraph exports.

All alerts carry a mandatory non-accusatory analyst-review notice.

---

## System Overview

```mermaid
flowchart LR
    U["Analyst Browser"] --> FE["React 19 + Vite UI"]
    FE -->|"Scrollytelling & Architecture"| L["Overview View (/)"]
    FE -->|"Workbench Modes"| WB["MuleTrace India & Peel-Chain OSINT"]
    FE -->|"Breach Simulator"| HK["Adversary Console (/hacker)"]

    WB -->|"REST /api/v1/mule/*"| API["FastAPI Backend"]
    WB -->|"REST /api/v1/osint & /blockchain"| API
    HK -->|"POST /api/v1/attack/launch"| API

    API --> MS["MuleLiveSession & Detector Engine"]
    API --> RS["RedString OSINT / Blockchain / Correlation"]
    API --> SIM["SimulationEngine (In-Memory)"]

    MS --> EXP["Metrics, Case Summary & JSON/GraphML Export"]
    RS --> DATA["Synthetic JSON Telemetry (backend/data/raw)"]
```

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **5 Synthetic Fraud Scenarios** | Switch live between `Common Synthetic`, `Mule Ring`, `Fan-Out`, `Fan-In`, and `Rapid Onward` labeled UPI/IMPS/NEFT graphs. |
| **Explainable Alerts vs Cleared** | Prioritized alert queue with plain-language reasons, supporting metrics, and explicit rationales for legitimate cleared accounts. |
| **Connected-Account Graph & Time-Replay** | Interactive React Flow (`@xyflow/react`) graph with a chronological `+Ns` replay scrubber, play/pause animation, and color-coded edges. |
| **Downstream Money Trail Tracer** | BFS chronological multi-hop tracer (up to 8 hops) isolating outbound fund movement paths in cyan. |
| **Live TX Sandbox & Playbooks** | Inject custom UPI/IMPS/NEFT transfers or trigger 1-click playbooks (`hijack_legit`, `spray_fanout`, `ring_hop`) with instant re-scoring. |
| **What-If Detection Lab** | Tune `risk_threshold`, `pass_through_cutoff`, `rapid_window_seconds`, `shared_device_weight`, and `fan_min_txs` live. |
| **Custom CSV / JSON Upload** | Upload or paste custom transaction graphs directly into the live engine via `POST /api/v1/mule/upload`. |
| **Analyst Verdicts & Metrics** | Freeze/Escalate accounts or mark False Positives with live **Precision**, **Recall**, **False-Alert Rate**, and confusion matrix updates. |
| **Case Summary & Graph Export** | Auto-generate Markdown investigator reports with copy-to-clipboard and download connected subgraphs as `JSON` or `GraphML`. |
| **Peel-Chain OSINT & Circadian Match** | 3-column workbench correlating flagged OSINT intercepts, NetworkX peel-chain topology, puppeteer clusters, and circadian sleep/dormancy overlap. |
| **Adversary Console (`/hacker`)** | Launch synthetic breach events that synchronize OSINT, peel-chain, and MuleTrace state and trigger a live crimson war-room alert modal. |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 3, `@xyflow/react` (React Flow), Framer Motion, GSAP, Lenis, OGL, Lucide React, `@number-flow/react` |
| **Backend** | Python 3.9+, FastAPI, Uvicorn, Pydantic, NetworkX, Pandas, HTTPX, `eval_type_backport` |
| **Data & Formats** | JSON, CSV, GraphML (XML), REST API (dual `/` and `/api/v1/` prefixes, CORS enabled), HTML5 Canvas (300 WebP frames) |
| **Tooling** | ESLint, TypeScript ESLint, PostCSS, Autoprefixer, Sharp (`frontend/process_frames.cjs`) |

---

## Prerequisites

- **Python** `3.9+` (tested with `3.9.6`; `eval_type_backport` enables Python 3.10+ union syntax in Pydantic v2)
- **Node.js** `20+` (tested with `22.14.0`) and **npm**

---

## Local Setup & Run Instructions

### 1. Clone the Repository

```bash
git clone https://github.com/amishiverma/muletrace.git
cd muletrace
```

### 2. Install & Start the Backend (FastAPI)

From the project root:

```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

*(Alternatively, run `cd backend && uvicorn main:app --reload`, which re-exports `backend.api.main:app`.)*

- **API Base URL:** `http://127.0.0.1:8000` (routes are registered under both `/` and `/api/v1/`)
- **Interactive Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`

### 3. Install & Start the Frontend (React + Vite)

Open a second terminal from the project root:

```bash
cd frontend
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

- **App URL:** `http://127.0.0.1:5173/`
- **Adversary Console:** `http://127.0.0.1:5173/hacker`
- **Direct Breach View:** `http://127.0.0.1:5173/?breach=true`

### Optional: Custom Backend Port (`VITE_API_URL`)

By default, the frontend targets `http://<current-hostname>:8000` (defined in `frontend/src/services/api.ts`). If port `8000` is already in use, start the backend on another port (e.g., `8001`) and pass `VITE_API_URL`:

```bash
# Terminal 1 (Backend on 8001)
uvicorn backend.api.main:app --host 127.0.0.1 --port 8001 --reload

# Terminal 2 (Frontend pointing to 8001)
cd frontend
VITE_API_URL=http://127.0.0.1:8001 npm run dev -- --host 127.0.0.1 --port 5173
```

### Build & Lint Commands

```bash
cd frontend
npm run build     # Type-check with tsc -b and build production bundle
npm run lint      # Run ESLint across frontend/src
```

---

## Project Structure

```text
muletrace/
├── backend/
│   ├── main.py                      # Compatibility entry point re-exporting FastAPI app
│   ├── requirements.txt             # Python dependencies
│   ├── api/
│   │   ├── main.py                  # FastAPI routes (dual / and /api/v1/ prefixes)
│   │   └── simulation.py            # SimulationEngine & dynamic attack generators
│   ├── mule_engine/
│   │   ├── generator.py             # 5 synthetic UPI/IMPS/NEFT fraud scenarios
│   │   ├── detector.py              # Tunable explainable risk scorer & trail tracer
│   │   ├── session.py               # Mutable in-memory session, playbooks & CSV loader
│   │   ├── metrics.py               # Precision, Recall, False-Alert Rate & confusion matrix
│   │   └── exporter.py              # Markdown case summary & JSON/GraphML export
│   ├── osint_engine/
│   │   ├── parser.py                # Regex intent classifier & payload inspector
│   │   └── sleep_cycle.py           # 24h UTC binning & inactivity window detector
│   ├── blockchain_engine/
│   │   ├── graph_builder.py         # NetworkX DiGraph builder & summary payload
│   │   └── dormancy.py              # On-chain dormancy window analysis
│   ├── correlation_engine/
│   │   ├── correlator.py            # Weighted OSINT–blockchain suspect ranking
│   │   └── timeline_builder.py      # Unified chronological risk-scored timeline
│   ├── tracker/                     # Timing/puppeteer cluster & fracture utilities
│   └── data/raw/                    # Pre-generated synthetic JSON datasets & script
├── frontend/
│   ├── package.json                 # Frontend dependencies & scripts
│   ├── vite.config.ts               # Vite configuration
│   ├── tailwind.config.js           # Tailwind CSS configuration
│   ├── process_frames.cjs           # Sharp script for scrollytelling WebP frames
│   ├── public/frames/               # Pre-processed WebP frames for landing canvas
│   └── src/
│       ├── App.tsx                  # Root shell, routing (/ & /hacker), siren modal
│       ├── services/api.ts          # Typed API client, adapters & polling hooks
│       ├── pages/HackerTerminal.tsx # /hacker Adversary Exploit Injection Console
│       └── components/
│           ├── MuleTraceWorkbench.tsx   # Main MuleTrace workbench & interactive labs
│           ├── ForensicArchitecture.tsx # Architecture overview cards
│           ├── SuspectDossier.tsx       # Guilt score & circadian dormancy dossier
│           ├── FloatingNavbar.tsx       # View switcher capsule navbar
│           ├── WordRevealNarrative.tsx  # Scroll-linked incident narrative
│           ├── graph/PeelChainFlow.tsx  # React Flow peel-chain DAG visualization
│           └── scrollytelling/CanvasScrollytelling.tsx # HTML5 Canvas sequence
├── README.md                        # Project overview & local setup guide
├── DOCUMENTATION.md                 # Full technical architecture & API reference
└── project_board.md                 # Implementation phase tracker
```

---

## Documentation

For detailed system architecture diagrams, end-to-end sequence flows, fraud topology graphs, complete API route tables, Pydantic request schemas, and scoring logic, see **[DOCUMENTATION.md](./DOCUMENTATION.md)**.

---

## Disclaimer

All accounts, UPI handles, devices, transfers, OSINT posts, wallet addresses, and breach simulations in this repository are **100% synthetic/mock data** created solely for demonstration, education, and hackathon evaluation. Alerts generated by MuleTrace India indicate **potential risk patterns for human analyst review** and must never be treated as proof of wrongdoing by any individual or account holder. State mutations (injected transfers, tuned parameters, analyst verdicts, and active simulations) are stored **in memory only** and reset when the backend restarts or when the Reset action is triggered.
