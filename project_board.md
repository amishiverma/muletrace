# MuleTrace India — Project Board

## Architecture Overview
- **Base**: Replicated from `HackForge_MindOverMatter` (FastAPI + NetworkX + Pandas backend, React 19 + Vite + Tailwind + `@xyflow/react` frontend, `/hacker` live adversarial simulator).
- **MuleTrace India Extensions (`backend/mule_engine/`)**:
  - `generator.py`: Synthetic labeled UPI/digital-payment transaction graph (accounts, devices, beneficiaries, transfers) with injected mule rings, fan-out, fan-in, rapid onward transfers, and legitimate accounts.
  - `detector.py`: Explainable behavioural & connected-activity scorer with plain-language reasons, supporting context, and cleared legitimate-account rationales.
  - `metrics.py`: Ground-truth evaluation (Precision, Recall, False-Alert Rate).
  - `exporter.py`: Auto-generated investigator case summary & JSON/GraphML subgraph export.
- **Frontend Workbench**: Scenario selector, Precision/Recall/False-Alert metrics bar, Alert & Legitimate-Account explainability panel, Connected-Account React Flow graph with **Time-Replay** scrubber, **Case Summary** modal, **Export Graph** download, and mandatory non-accusatory review disclaimer.

## Phases
- [x] **Phase 1: Base Replication** — Replicate `HackForge_MindOverMatter` backend & frontend into `muletrace/`, verify baseline tests & build.
- [x] **Phase 2: MuleTrace Domain Engine** — Implement `backend/mule_engine/` (`generator.py`, `detector.py`, `metrics.py`, `exporter.py`).
- [x] **Phase 3: Backend API & Simulation Wiring** — Add `/mule/*` endpoints and extend `/attack/launch` for MuleTrace scenarios.
- [x] **Phase 4: Frontend MuleTrace Workbench & Bonus Features** — Wire scenario switcher, metrics bar, explainable alert/legitimate-account inspector, time-replay graph, case summary, and graph export.
- [x] **Phase 5: Integration Testing & GitHub Commit** — Run full-stack integration tests, verify all wirings end-to-end, and push final commit to `muletrace` repo.
