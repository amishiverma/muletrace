# MuleTrace India — Technical Documentation

Comprehensive engineering reference for the **MuleTrace India** coordinated mule-network workbench and **Project RedString** OSINT–blockchain correlation engine.

> For quick-start setup and run commands, see [README.md](./README.md).

---

## Table of Contents

1. [High-Level System Architecture](#1-high-level-system-architecture)
2. [End-to-End Investigation & Scoring Sequence](#2-end-to-end-investigation--scoring-sequence)
3. [Fraud Pattern & Peel-Chain Graph Topologies](#3-fraud-pattern--peel-chain-graph-topologies)
4. [Risk Scoring & Correlation Engine Logic](#4-risk-scoring--correlation-engine-logic)
5. [API Endpoints Reference](#5-api-endpoints-reference)
6. [Request & Response Data Models](#6-request--response-data-models)
7. [Workflow & Feature Walkthrough](#7-workflow--feature-walkthrough)
8. [Synthetic Scenarios, Playbooks & Export Formats](#8-synthetic-scenarios-playbooks--export-formats)
9. [Important Operational Notes & Disclaimer](#9-important-operational-notes--disclaimer)

---

## 1. High-Level System Architecture

The application follows a decoupled client–server architecture: a **React 19 + Vite + TypeScript** frontend communicating over REST JSON with a **FastAPI** backend backed by in-memory mutable simulation state and synthetic datasets.

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + Vite :5173)"]
        NAV["FloatingNavbar & App.tsx Router"]
        LAND["Landing Overview (CanvasScrollytelling + WordReveal + ForensicArchitecture)"]
        MTW["MuleTraceWorkbench (React Flow, Labs, Time-Replay, Case Summary)"]
        PCO["Peel-Chain OSINT View (OSINT Feed + PeelChainFlow + SuspectDossier)"]
        HT["HackerTerminal (/hacker Adversary Console)"]
        API_C["Typed API Layer (src/services/api.ts)"]

        NAV --> LAND
        NAV --> MTW
        NAV --> PCO
        NAV --> HT
        MTW --> API_C
        PCO --> API_C
        HT --> API_C
        NAV -->|"1.5s poll /alerts/latest"| API_C
    end

    subgraph Server["Backend (FastAPI + Uvicorn :8000)"]
        ROUTES["FastAPI Router (Dual / and /api/v1/ Prefixes)"]

        subgraph MuleEngine["MuleTrace Domain Engine (backend/mule_engine)"]
            GEN["generator.py (5 Synthetic Scenarios)"]
            SESS["session.py (MuleLiveSession In-Memory)"]
            DET["detector.py (Tunable Scorer & Trail Tracer)"]
            MET["metrics.py (Precision / Recall / False-Alert)"]
            EXP["exporter.py (Case Summary & JSON/GraphML)"]
        end

        subgraph RedString["RedString Engines"]
            OSINT["osint_engine (parser.py & sleep_cycle.py)"]
            BC["blockchain_engine (graph_builder.py & dormancy.py)"]
            CORR["correlation_engine (correlator.py & timeline_builder.py)"]
            TRK["tracker (timing_engine.py Puppeteer Clusters)"]
        end

        SIM["simulation.py (SimulationEngine Singleton)"]
        RAW["backend/data/raw (osint_chatter.json & blockchain_txs.json)"]

        ROUTES --> SESS
        ROUTES --> DET
        ROUTES --> MET
        ROUTES --> EXP
        ROUTES --> OSINT
        ROUTES --> BC
        ROUTES --> CORR
        ROUTES --> TRK
        ROUTES --> SIM
        SESS --> GEN
        SIM --> GEN
        OSINT --> RAW
        BC --> RAW
        CORR --> OSINT
        CORR --> BC
    end

    API_C <-->|"HTTP JSON + CORS"| ROUTES
```

### Frontend-to-Backend Connection

- **`BASE_URL`** in `frontend/src/services/api.ts` resolves to `import.meta.env.VITE_API_URL` if provided; otherwise `http://<window.location.hostname>:8000`.
- **CORS** is configured on FastAPI with `CORSMiddleware(allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])`.
- **Live breach polling:** `App.tsx` polls `GET /api/v1/alerts/latest` every `1500 ms`. When `is_under_attack` flips from `false` to `true`, the UI opens the fullscreen crimson alert modal, switches to the workbench, plays an optional Web Audio chime, and triggers data refresh.

---

## 2. End-to-End Investigation & Scoring Sequence

The diagram below traces the real data flow across scenario loading, live transfer/playbook injection, adversary breach launching, backend re-scoring, explainable queue rendering, and analyst case action.

```mermaid
sequenceDiagram
    actor Analyst as "Analyst / Evaluator"
    participant UI as "MuleTraceWorkbench / App.tsx"
    participant Hacker as "HackerTerminal (/hacker)"
    participant API as "FastAPI (/api/v1/*)"
    participant Sess as "MuleLiveSession / SimulationEngine"
    participant Det as "detector.py & metrics.py"
    participant Exp as "exporter.py"

    Analyst->>UI: "Open Workbench & select scenario"
    UI->>API: "GET /api/v1/mule/graph?scenario=common_synthetic"
    API->>Sess: "get_graph(scenario, override)"
    API->>Det: "analyze_mule_network(graph, config, verdicts)"
    Det-->>API: "alerts, cleared_accounts, applied_config"
    API->>Det: "evaluate_detection(accounts, alerts)"
    Det-->>API: "precision, recall, false_alert_rate, confusion_matrix"
    API-->>UI: "Graph + Alerts + Cleared + Metrics + Event Log"

    alt "Live TX Sandbox / One-Click Playbook"
        Analyst->>UI: "Inject TX or click Playbook (e.g. hijack_legit)"
        UI->>API: "POST /api/v1/mule/playbook or /inject-tx"
        API->>Sess: "Mutate transfers, devices & beneficiaries"
        API->>Det: "Re-score network & diff newly flagged accounts"
        API-->>UI: "Updated graph + newly_flagged_accounts + event_log"
    else "What-If Threshold Tuning"
        Analyst->>UI: "Adjust slider (threshold / cutoff / window / weights)"
        UI->>API: "POST /api/v1/mule/analyze"
        API->>Sess: "update_config(scenario, overrides)"
        API->>Det: "Re-evaluate all accounts against new config"
        API-->>UI: "Updated alerts, cleared_accounts & metrics"
    else "Adversary Console Breach (/hacker)"
        Analyst->>Hacker: "Configure alias, sleep window, amount & mule pattern"
        Hacker->>API: "POST /api/v1/attack/launch"
        API->>Sess: "Generate OSINT + Peel-Chain + Mule scenario"
        UI->>API: "GET /api/v1/alerts/latest (1.5s poll)"
        API-->>UI: "is_under_attack=true -> War Room Siren Modal"
    end

    Analyst->>UI: "Inspect Alerts vs Cleared & click Trace Trail"
    UI->>API: "GET /api/v1/mule/trace/{account_id}?scenario=..."
    API-->>UI: "trail_accounts, trail_tx_ids, hop_count, total_moved_inr"

    Analyst->>UI: "Click Freeze / Escalate (or Mark Safe FP)"
    UI->>API: "POST /api/v1/mule/verdict"
    API->>Sess: "set_verdict(scenario, account_id, verdict)"
    API->>Det: "Re-classify account & recalculate metrics"
    API-->>UI: "Updated queue & FROZEN / FP SAFE badge"

    Analyst->>UI: "Generate Case Summary / Export Graph"
    UI->>API: "GET /api/v1/mule/case-summary/{account_id}"
    API->>Exp: "generate_case_summary()"
    API-->>UI: "Markdown Investigator Report"
    UI->>API: "GET /api/v1/mule/export/{account_id}?format=graphml"
    API->>Exp: "export_subgraph(fmt='graphml' or 'json')"
    API-->>UI: "Downloadable GraphML / JSON subgraph"
```

---

## 3. Fraud Pattern & Peel-Chain Graph Topologies

### 3A. MuleTrace Coordinated Fraud Topologies (UPI / IMPS / NEFT)

The synthetic generator (`backend/mule_engine/generator.py`) models four core suspicious topologies alongside legitimate baseline accounts sharing zero mule device links.

```mermaid
flowchart LR
    subgraph Ring["Mule Ring (Shared Device & Beneficiary)"]
        R1["Mule A (DEV-RING)"] -->|"IMPS"| R2["Mule B (DEV-RING)"]
        R2 -->|"UPI"| R3["Mule C (DEV-RING)"]
        R3 -->|"IMPS"| R4["Mule D (DEV-RING)"]
        R4 -->|"Cycle back"| R1
    end

    subgraph FanOut["Fan-Out Splitting (Hub -> Exits)"]
        FS["Source / Victim"] -->|"Large Credit"| FH["Mule Hub"]
        FH -->|"Split 1"| E1["Exit Mule 1"]
        FH -->|"Split 2"| E2["Exit Mule 2"]
        FH -->|"Split 3"| E3["Exit Mule 3"]
        FH -->|"Split 4"| E4["Exit Mule 4"]
        FH -->|"Split 5"| E5["Exit Mule 5"]
    end

    subgraph FanIn["Fan-In Aggregation (Feeders -> Aggregator)"]
        F1["Feeder 1"] -->|"Small UPI"| AGG["Central Aggregator"]
        F2["Feeder 2"] -->|"Small UPI"| AGG
        F3["Feeder 3"] -->|"Small UPI"| AGG
        F4["Feeder 4"] -->|"Small UPI"| AGG
    end

    subgraph Rapid["Rapid Onward Pass-Through"]
        SRC["Inbound Credit"] -->|"T = 0s"| DORM["New KYC Dormant Acc"]
        DORM -->|"96% forwarded <= 90s"| OUT["Downstream Cash-Out"]
    end
```

### 3B. Project RedString Peel-Chain & OSINT Attribution Topology

`backend/api/simulation.py` and `backend/blockchain_engine/graph_builder.py` build a 3-stage directed peel-chain DAG (`exploit_root -> mixer -> exit`), while `correlator.py` fuses OSINT sleep windows with on-chain dormancy windows.

```mermaid
flowchart LR
    subgraph OnChain["On-Chain Peel-Chain DAG (NetworkX DiGraph)"]
        ROOT["Hop 0: Exploit Root Wallet"] --> M1["Hop 1: Mixer Pool (Railgun / Tornado / Bridge)"]
        M1 --> M2["Hop 1b: Relay / OTC Desk"]
        M2 --> X1["Hop 2: Exit Wallet 01"]
        M2 --> X2["Hop 2: Exit Wallet 02"]
        M2 --> XN["Hop 2: Exit Wallet N (up to 50)"]
    end

    subgraph OSINT["OSINT & Circadian Layer"]
        POSTS["Forum / Telegram / IRC Chatter"] --> INTENT["parser.py (Boast / Panic / Entropy)"]
        POSTS --> SLEEP["sleep_cycle.py (24h UTC Binning)"]
    end

    subgraph Fusion["Correlation Engine (correlator.py)"]
        DORM["dormancy.py (On-Chain Blackout Window)"]
        PUPP["timing_engine.py (Puppeteer <= 2s Clusters)"]
        RANK["Suspect Leaderboard (Weighted Probability)"]
    end

    M2 --> DORM
    M2 --> PUPP
    SLEEP -->|"45% Temporal Overlap"| RANK
    INTENT -->|"25% Flagged Rate + 15% Platform Risk"| RANK
    DORM -->|"15% Dormancy Score"| RANK
```

---

## 4. Risk Scoring & Correlation Engine Logic

### 4.1 MuleTrace Account-Behaviour Scoring (`backend/mule_engine/detector.py`)

Each account begins at `score = 0` and accumulates risk points from the following implemented rule signals. The final score is clamped to `[0, 100]`.

| # | Signal | Trigger Condition | Default Weight | Pattern Tag |
| :-: | :--- | :--- | :---: | :--- |
| 1 | **Shared Device Cluster** | `len(shared_device_accounts) >= 2` (includes both registered `device_id` and devices observed on outbound transfers) | `+35` (`shared_device_weight`) | `Shared Device Cluster` |
| 2 | **Rapid Pass-Through** | `total_in > 0`, `outflow / inflow >= 0.80` (`pass_through_cutoff`), and `0 <= min_onward_sec <= 180` (`rapid_window_seconds`; scans deltas `<= 600s`) | `+35` (`rapid_pass_through_weight`) | `Rapid Onward Transfer` |
| 3 | **Fan-Out Splitting** | `len(outbound_txs) >= 3` (`fan_min_txs`) and `total_out >= 100000.0` INR (`fan_min_amount_inr`) | `+30` (`fan_weight`) | `Fan-Out Splitting` |
| 4 | **Fan-In Aggregation** | `len(inbound_txs) >= 3` (`fan_min_txs`) and `total_in >= 100000.0` INR (`fan_min_amount_inr`) | `+30` (`fan_weight`) | `Fan-In Aggregation` |
| 5 | **Shared Beneficiary + New KYC** | `len(shared_beneficiary_accounts) >= 1` and `kyc_age_days < 45` (`new_kyc_days`) | `+20` (fixed) | *(contextual signal)* |
| 6 | **Sudden Volume Spike** | `avg_monthly_inr > 0` and `max(inflow, outflow) > avg_monthly_inr * 4.0` (`volume_spike_multiplier`) | `+15` (fixed) | *(contextual signal)* |

> Live-injected outbound transfers that trigger none of the pattern tags above receive an informational monitoring note (`"Live-injected transfer under active analyst monitoring."`).

#### Default Thresholds (`DEFAULT_CONFIG`)

| Parameter | Default | UI Range (What-If Lab) | Description |
| :--- | :---: | :---: | :--- |
| `risk_threshold` | `45` | `15 – 90` (API `10 – 95`) | Minimum score required to flag an account in `alerts`. |
| `pass_through_cutoff` | `0.80` | `0.20 – 1.00` (API `0.10 – 1.00`) | Minimum `outflow / inflow` ratio for rapid pass-through. |
| `rapid_window_seconds` | `180` | `30 – 600` (API `10 – 600`) | Maximum seconds between inbound and onward transfer. |
| `shared_device_weight` | `35` | `0 – 60` | Points added when an account shares a device with 2+ others. |
| `fan_min_txs` | `3` | `2 – 8` (API `2 – 10`) | Minimum inbound/outbound transfers for fan-in/out signals. |
| `fan_min_amount_inr` | `100000.0` | Backend default | Minimum total INR volume for fan-in/out signals. |
| `fan_weight` | `30` | API `0 – 60` | Points added for fan-out or fan-in detection. |
| `rapid_pass_through_weight` | `35` | Backend default | Points added for rapid onward pass-through. |
| `new_kyc_days` | `45` | Backend default | Threshold for recent KYC age when paired with a shared beneficiary. |
| `volume_spike_multiplier` | `4.0` | Backend default | Multiple above monthly baseline triggering a spike signal. |

#### Classification & Analyst Override Precedence

1. **Baseline rule:** `is_flagged = score >= risk_threshold`.
2. **Override:**
   - `analyst_verdict == "false_positive"` forces `is_flagged = False` (moves account to `cleared_accounts`).
   - `analyst_verdict == "escalated"` forces `is_flagged = True` (pins account to top of `alerts`).
3. **Risk level:**
   - `"HIGH"` if flagged and (`score >= 70` or `verdict == "escalated"`).
   - `"MEDIUM"` if flagged and `score < 70`.
   - `"CLEARED"` if not flagged.

#### Ground-Truth Metrics (`backend/mule_engine/metrics.py`)

Evaluates flagged alerts against synthetic `is_mule_ground_truth` labels:

- `precision = TP / (TP + FP)` (defaults to `1.0` when `TP + FP == 0`)
- `recall = TP / (TP + FN)` (defaults to `1.0` when `TP + FN == 0`)
- `false_alert_rate = FP / (FP + TN)` (defaults to `0.0` when `FP + TN == 0`)

### 4.2 RedString Correlation & Timing Logic

- **Composite suspect probability (`backend/correlation_engine/correlator.py`):**
  - `P = 0.45 * temporal_overlap + 0.25 * flagged_rate + 0.15 * platform_risk + 0.15 * dormancy_score`
- **OSINT platform risk (`backend/osint_engine/parser.py`):** `darkweb_forum = 1.0`, `Telegram = 0.8`, `IRC = 0.6`.
- **Intent classification:** Regex taxonomy flags `boast` and `panic` posts; `inspect_payload()` also checks Base64/Hex-encoded text and Shannon entropy.
- **Circadian sleep cycle (`backend/osint_engine/sleep_cycle.py`):** Bins timestamps into 24 UTC hours and locates the circular contiguous 8-hour inactivity window with the lowest post count.
- **Puppeteer clusters (`backend/tracker/timing_engine.py`):** Sliding two-pointer scan (`O(n log n)`) grouping transactions fired within `time_window_seconds = 2`.

---

## 5. API Endpoints Reference

All endpoints in `backend/api/main.py` are registered under **both** `/` and `/api/v1/` prefixes (e.g., `/mule/graph` and `/api/v1/mule/graph`).

### Meta & Simulation Endpoints

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/api/v1/health` | Liveness probe returning `status`, `project`, and `version`. |
| `POST` | `/api/v1/attack/launch` | Launches a dynamic synthetic breach across OSINT, blockchain peel-chain, and MuleTrace graphs. |
| `GET` | `/api/v1/alerts/latest` | Returns current real-time breach alert state polled by the frontend. |
| `POST` | `/api/v1/simulation/reset` | Resets `SimulationEngine` back to baseline static state. |

### MuleTrace India Endpoints

| Method | Endpoint | Query / Body | Description |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/v1/mule/scenarios` | — | Returns `SCENARIO_CATALOG` (all 5 scenario IDs, names, descriptions). |
| `GET` | `/api/v1/mule/graph` | `?scenario=...` | Returns full live graph, `alerts`, `cleared_accounts`, `metrics`, `active_config`, `default_config`, `analyst_verdicts`, `event_log`, and `review_notice`. |
| `POST` | `/api/v1/mule/analyze` | `MuleAnalyzeRequest` | Updates tunable What-If parameters and returns re-scored payload. |
| `POST` | `/api/v1/mule/inject-tx` | `MuleInjectTxRequest` | Injects a live UPI/IMPS/NEFT transfer (auto-creates unknown account IDs), updates device/beneficiary links, and returns `injected_tx` and `newly_flagged_accounts`. |
| `POST` | `/api/v1/mule/playbook` | `MulePlaybookRequest` | Executes a 1-click attack playbook (`hijack_legit`, `spray_fanout`, `ring_hop`). |
| `POST` | `/api/v1/mule/verdict` | `MuleVerdictRequest` | Applies or clears an analyst verdict (`escalated`, `false_positive`, `clear`, or `null`). |
| `POST` | `/api/v1/mule/upload` | `MuleUploadRequest` | Loads a custom CSV or JSON graph into the active live session. |
| `GET` | `/api/v1/mule/trace/{account_id}` | `?scenario=...` | Runs chronological downstream BFS trace (max 8 hops). |
| `POST` | `/api/v1/mule/reset` | `?scenario=...` | Resets the selected scenario back to its clean synthetic baseline. |
| `GET` | `/api/v1/mule/alerts` | `?scenario=...` | Returns prioritized alerts, cleared accounts, metrics, active config, and notice. |
| `GET` | `/api/v1/mule/alert/{account_id}` | `?scenario=...` | Returns explainability record for a single account (`404` if missing). |
| `GET` | `/api/v1/mule/case-summary/{account_id}` | `?scenario=...` | Generates Markdown investigator case summary report (`404` if missing). |
| `GET` | `/api/v1/mule/export/{account_id}` | `?scenario=...&format=json\|graphml` | Downloads suspicious connected subgraph as JSON or GraphML XML attachment. |

### RedString OSINT, Blockchain & Correlation Endpoints

| Method | Endpoint | Query Params | Description |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/v1/osint/feed` | `flagged_only`, `author`, `limit` | Enriched OSINT feed, author profiles, and circadian inactivity windows. |
| `GET` | `/api/v1/blockchain/nodes` | `role` (`exploit_root\|mixer\|exit`) | NetworkX wallet graph (`nodes`, `edges`, `summary`), dormancy summary, and puppeteer clusters. |
| `GET` | `/api/v1/correlation/timeline` | `include_neutral`, `severity`, `limit` | Unified chronological timeline merging OSINT posts and blockchain transactions. |
| `GET` | `/api/v1/suspects/leaderboard` | `top_n` | Ranked suspect leaderboard with composite probability scores and wallet matches. |

---

## 6. Request & Response Data Models

### MuleTrace Request Bodies (Pydantic, `backend/api/main.py`)

| Model | Fields & Constraints |
| :--- | :--- |
| `MuleAnalyzeRequest` | `scenario: str = "common_synthetic"`, `risk_threshold: int \| None` (`10..95`), `pass_through_cutoff: float \| None` (`0.1..1.0`), `rapid_window_seconds: int \| None` (`10..600`), `shared_device_weight: int \| None` (`0..60`), `fan_min_txs: int \| None` (`2..10`), `fan_weight: int \| None` (`0..60`) |
| `MuleInjectTxRequest` | `scenario: str`, `from_account: str`, `to_account: str`, `amount_inr: float` (`> 0`), `device_id: str = "DEV-9921"`, `beneficiary_id: str = "BEN-VPA-77"`, `channel: str = "UPI"`, `delay_seconds: int = 35` (`1..3600`) |
| `MulePlaybookRequest` | `scenario: str = "common_synthetic"`, `playbook_id: str` (`hijack_legit`, `spray_fanout`, `ring_hop`) |
| `MuleVerdictRequest` | `scenario: str = "common_synthetic"`, `account_id: str`, `verdict: str \| None` (`escalated`, `false_positive`, `clear`, or `null`) |
| `MuleUploadRequest` | `scenario: str = "common_synthetic"`, `format: str = "csv"` (`csv` or `json`), `content: str` |

### Simulation Models (Pydantic, `backend/api/simulation.py`)

| Model | Key Fields & Defaults |
| :--- | :--- |
| `AttackLaunchRequest` | `attacker_alias: "@Phantom_0x"`, `sleep_start_hour: 4` (`0..23`), `sleep_end_hour: 11` (`0..23`), `boast_message`, `target_protocol`, `exploit_type`, `amount_usd: 42000000.0`, `mixer_route`, `mixer_type`, `wallet_splits: 38` (`1..50`), `peel_chain_depth: 38` (`1..50`), `mule_scenario: str \| None` |
| `AlertStatusResponse` | `is_under_attack: bool`, `incident_id: str`, `attacker_alias: str`, `amount_usd: float`, `target_protocol: str`, `exploit_type: str`, `mixer_route: str`, `peel_chain_depth: int`, `timestamp_utc: str` |

### Core MuleTrace Graph Schema

Each account in `accounts[]` includes `account_id`, `holder_label`, `account_type`, `kyc_age_days`, `avg_monthly_inr`, `device_id`, `beneficiary_ids`, `is_mule_ground_truth`, `pattern_tag`, and `upi_handle`. Each transfer in `transfers[]` includes `tx_id`, `from_account`, `to_account`, `amount_inr`, `timestamp_utc`, `offset_seconds`, `channel`, `device_id`, `beneficiary_id`, `hop_level`, and `pattern_tag`.

### Alert Item Response (`alerts[]` & `cleared_accounts[]`)

```json
{
  "account_id": "ACC-MULE-102",
  "holder_label": "Mule Ring Node #2",
  "upi_handle": "ring2.pay@ybl",
  "risk_score": 100,
  "risk_level": "HIGH",
  "analyst_verdict": null,
  "pattern_detected": "Shared Device Cluster",
  "plain_language_reasons": ["Shares device (DEV-9921) with 3 other accounts..."],
  "supporting_context": {
    "inflow_inr": 240000.0,
    "outflow_inr": 235000.0,
    "pass_through_ratio": 0.98,
    "min_onward_seconds": 30,
    "device_id": "DEV-9921",
    "shared_device_accounts": ["ACC-MULE-101", "ACC-MULE-103", "ACC-MULE-104"],
    "connected_accounts": ["ACC-MULE-101", "ACC-MULE-103"]
  },
  "review_notice": "Alert indicates potential risk for analyst review and must not be presented as proof of wrongdoing by any account holder."
}
```

---

## 7. Workflow & Feature Walkthrough

1. **Landing & Scrollytelling Overview (`/`):**
   - `CanvasScrollytelling.tsx` renders 300 pre-processed WebP frames on an HTML5 `<canvas>` bound to scroll progress (`h-[500vh]`), displaying animated loss counters via `@number-flow/react`.
   - `WordRevealNarrative.tsx` and `ForensicArchitecture.tsx` present the three-stage narrative (`1. The Exploit`, `2. The Conflict`, `3. The Fusion Engine`) and launch button into the workbench.
   - A discrete bottom-right floating link navigates to `/hacker`.
2. **MuleTrace India Workbench (Default Workbench Mode):**
   - Displays the mandatory non-accusatory review banner, scenario selector, live **Precision / Recall / False-Alert** bar with confusion counts (`TP / FP / FN / TN`), and a `Reset` button.
   - **Left Panel:** Switch between **Alerts** (prioritized risk queue) and **Cleared** (legitimate accounts with clearing rationales), plus a scrolling **Live Execution Log**.
   - **Center Panel:** Interactive React Flow graph showing color-coded edges (`red`: selected suspicious, `amber`: ring/split flow, `emerald`: legitimate, `fuchsia`: live injected, `cyan`: traced downstream).
   - **Right Panel:** Plain-language reasons, supporting context (`inflow/outflow`, `pass-through`, `device_id`, `KYC age`, `shared device accounts`), downstream trail tracer, verdict buttons, Case Summary modal, and `JSON` / `GraphML` downloads.
3. **Scenario Switching:**
   - Instant switching across `Common Synthetic`, `Mule Ring`, `Fan-Out`, `Fan-In`, and `Rapid Onward` refreshes the graph, alert queue, and ground-truth metrics.
4. **Time-Replay:**
   - Chronological play/pause animation and range slider filtering edges where `tx.offset_seconds <= replayOffset` so analysts can observe multi-hop layering unfold step by step.
5. **Downstream Money Trail Tracer:**
   - Clicking **Trace Downstream Money Trail** calls `GET /api/v1/mule/trace/{account_id}` and dims unrelated nodes/edges while highlighting the downstream path in cyan with the hop count badge.
6. **Live TX Sandbox & Playbooks (Default Open Drawer):**
   - Form fields to inject arbitrary transfers (`From Account`, `To Account`, `Amount ₹`, `Device ID`, `Beneficiary`, `Channel`, `Delay +sec`), auto-creating unknown account IDs.
   - One-click playbooks (`hijack_legit`, `spray_fanout`, `ring_hop`) immediately mutate graph state, flash a live toast with newly flagged accounts, and log events.
7. **What-If Detection Lab:**
   - Interactive sliders adjust `risk_threshold`, `pass_through_cutoff`, `rapid_window_seconds`, `shared_device_weight`, and `fan_min_txs` via `POST /api/v1/mule/analyze`, recalculating alerts and confusion-matrix metrics in real time.
8. **Upload Your Graph (CSV / JSON):**
   - Accepts file selection or pasted content; includes a built-in **Load Sample CSV** button. Expected CSV headers: `from_account,to_account,amount_inr[,device_id,beneficiary_id,channel,offset_seconds,is_mule]`.
9. **Peel-Chain OSINT Mode:**
   - Toggle button in the workbench header switches to the 3-column **OSINT Intercepts** | **Peel-Chain Topology (`PeelChainFlow`)** | **Suspect Attribution & Circadian Analysis (`SuspectDossier`)** view backed by `/api/v1/osint/feed`, `/api/v1/blockchain/nodes`, `/api/v1/correlation/timeline`, and `/api/v1/suspects/leaderboard`.
10. **Adversary Exploit Console (`/hacker`):**
    - Allows configuring an attacker handle, UTC sleep-schedule preset, boast/leak payload, UPI scam pattern (`mule_ring`, `fan_out`, `fan_in`, `rapid_onward`), amount, mixer route (`Railgun Shielded Pool` or `Tornado Cash`), and peel-chain fracture depth (`4–50` wallets).
    - Clicking **EXECUTE SMART CONTRACT EXPLOIT** posts to `/api/v1/attack/launch`, updates all backend telemetry simultaneously, and triggers the live crimson breach modal on open workbench tabs via the 1.5s alert poll.

---

## 8. Synthetic Scenarios, Playbooks & Export Formats

### Scenario Catalog (`backend/mule_engine/generator.py`)

| Scenario ID | Name | Focus |
| :--- | :--- | :--- |
| `common_synthetic` | Common Synthetic Graph (All Patterns) | Balanced dataset combining mule ring, fan-out, fan-in, rapid onward, and legitimate accounts. |
| `mule_ring` | Coordinated Mule Ring | Circular multi-hop movement across 4 accounts sharing a device and beneficiary. |
| `fan_out` | Fan-Out (Splitting) | Single hub splitting proceeds across 5 exit accounts within 3 minutes. |
| `fan_in` | Fan-In (Aggregation) | Multiple feeder accounts consolidating small UPI transfers into one aggregator. |
| `rapid_onward` | Rapid Onward Transfer | Newly KYC'd dormant account forwarding 96% of a large credit within 90 seconds. |

### One-Click Attack Playbooks (`backend/mule_engine/session.py`)

| Playbook ID | Effect |
| :--- | :--- |
| `hijack_legit` | Injects 3 transfers (`₹1.85L`, `₹92k`, `₹91k`) from `ACC-LEGIT-001` to `ACC-MULE-102/103/104` on shared device `DEV-9921`. |
| `spray_fanout` | Credits `ACC-LIVE-HUB` with `₹3.6L`, then sprays `₹87.5k` each to `ACC-LIVE-EX1..4` on `DEV-9921` within 48s. |
| `ring_hop` | Injects a 3-hop circular ring `ACC-LIVE-R1 -> R2 -> R3 -> R1` (`₹2.1L`, `₹2.05L`, `₹2.0L`) on `DEV-9921`. |

### Export Formats (`backend/mule_engine/exporter.py`)

- **Case Summary:** Structured Markdown containing generation timestamp, scenario, account ID/handle, risk score/level, mandatory review notice, plain-language signals, supporting context, and up to 15 related transfers.
- **JSON Subgraph:** `{ "export_format": "json", "root_account": "...", "nodes": [...], "edges": [...] }`.
- **GraphML XML Subgraph:** Directed `<graph id="MuleTraceSubgraph" edgedefault="directed">` compatible with Gephi, Cytoscape, and NetworkX (`label`, `device_id`, `amount_inr`, `timestamp_utc` attributes).

---

## 9. Important Operational Notes & Disclaimer

- **In-memory persistence:** `mule_session` (`MuleLiveSession`) and `simulation_engine` (`SimulationEngine`) store state strictly in memory. Restarting Uvicorn or invoking `/reset` restores clean synthetic baselines.
- **No external network calls required at runtime:** All mock telemetry, scenario generation, detection scoring, and exports execute locally without external API keys or `.env` secrets.
- **Non-accusatory review notice:** Every alert, UI banner, and generated case summary reiterates that risk signals are **indicators for human analyst review**, not proof of wrongdoing.
- **Synthetic data only:** No real banking, UPI, personal identity, or live blockchain wallet data is included or processed by this prototype.
