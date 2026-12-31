"""
main.py
FastAPI Delivery Layer — Phase 5, Project RedString
Serves endpoints backed by the OSINT/blockchain/correlation engines.
CORS is fully open for Amishi's Next.js frontend.

All endpoints are registered under both `/` and `/api/v1/` route prefixes:
  - /osint/feed & /api/v1/osint/feed
  - /blockchain/nodes & /api/v1/blockchain/nodes
  - /correlation/timeline & /api/v1/correlation/timeline
  - /suspects/leaderboard & /api/v1/suspects/leaderboard
  - /health & /api/v1/health
  - /attack/launch & /api/v1/attack/launch
  - /alerts/latest & /api/v1/alerts/latest
  - /simulation/reset & /api/v1/simulation/reset
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

# ── Path bootstrap ─────────────────────────────────────────────────────────────
ROOT = Path(__file__).parent.parent.parent
sys.path.insert(0, str(ROOT))

from backend.osint_engine.parser import parse_feed, build_author_profiles
from backend.osint_engine.sleep_cycle import analyze_sleep_cycles
from backend.blockchain_engine.graph_builder import build_full_graph_payload
from backend.blockchain_engine.dormancy import analyze_blockchain_dormancy
from backend.correlation_engine.correlator import run_correlation
from backend.correlation_engine.timeline_builder import build_timeline
from backend.tracker.timing_engine import detect_puppeteer_clusters
from backend.api.simulation import (
    AttackLaunchRequest,
    AlertStatusResponse,
    simulation_engine,
)
from pydantic import BaseModel, Field

from backend.mule_engine import (
    SCENARIO_CATALOG,
    DEFAULT_CONFIG,
    analyze_mule_network,
    trace_downstream_trail,
    evaluate_detection,
    generate_case_summary,
    export_subgraph,
    mule_session,
)

# ── App Init ───────────────────────────────────────────────────────────────────
app = FastAPI(
    title="RedString API",
    description="OSINT-Blockchain Correlation Engine — Project RedString",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR = ROOT / "backend" / "data" / "raw"


# ── Data Loaders ──────────────────────────────────────────────────────────────

def _load_disk_osint_posts() -> list[dict]:
    path = DATA_DIR / "osint_chatter.json"
    if not path.exists():
        raise FileNotFoundError(
            f"osint_chatter.json not found at {path}. Run generate_mock_data.py first."
        )
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _load_disk_chain_txs() -> list[dict]:
    path = DATA_DIR / "blockchain_txs.json"
    if not path.exists():
        raise FileNotFoundError(
            f"blockchain_txs.json not found at {path}. Run generate_mock_data.py first."
        )
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _cached_osint_posts() -> list[dict]:
    return simulation_engine.get_osint_posts(_load_disk_osint_posts)


def _cached_chain_txs() -> list[dict]:
    return simulation_engine.get_chain_txs(_load_disk_chain_txs)


def _handle_missing(exc: FileNotFoundError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={"error": "Data not available", "detail": str(exc)},
    )


# ── Route Handlers ────────────────────────────────────────────────────────────

def _health_handler() -> dict[str, str]:
    """Liveness probe."""
    return {"status": "ok", "project": "RedString", "version": "1.0.0"}


def _osint_feed_handler(
    flagged_only: bool = False,
    author: Optional[str] = None,
    limit: int = 100,
) -> dict[str, Any] | JSONResponse:
    """
    Enriched OSINT post feed with intent classification and author profiles.
    Includes per-author circadian sleep cycle analysis.
    """
    try:
        raw_posts = _cached_osint_posts()
    except FileNotFoundError as exc:
        return _handle_missing(exc)

    enriched = parse_feed(raw_posts)

    if flagged_only:
        enriched = [p for p in enriched if p["is_flagged"]]
    if author:
        enriched = [p for p in enriched if p["author"].lower() == author.lower()]

    enriched.sort(key=lambda p: p.get("timestamp_utc", ""), reverse=True)
    enriched = enriched[:limit]

    profiles = build_author_profiles(enriched)
    sleep_cycles = analyze_sleep_cycles(enriched)

    for handle, cycle in sleep_cycles.items():
        if handle in profiles:
            profiles[handle]["sleep_window"] = cycle["inactivity_window"]
            profiles[handle]["peak_hour_utc"] = cycle["peak_hour_utc"]

    return {
        "posts": enriched,
        "author_profiles": profiles,
        "meta": {
            "total_posts": len(enriched),
            "flagged_only": flagged_only,
            "author_filter": author,
        },
    }


def _blockchain_nodes_handler(
    role: Optional[str] = None,
) -> dict[str, Any] | JSONResponse:
    """
    Blockchain transaction graph — nodes (wallets) + edges (transfers) + summary.
    Includes dormancy analysis aligned to OSINT blackout window and puppeteer clusters.
    """
    try:
        txs = _cached_chain_txs()
    except FileNotFoundError as exc:
        return _handle_missing(exc)

    payload = build_full_graph_payload(txs)
    dormancy = analyze_blockchain_dormancy(txs)

    nodes = payload["nodes"]
    edges = payload["edges"]

    if role:
        nodes = [n for n in nodes if n["role"] == role]
        node_ids = {n["id"] for n in nodes}
        edges = [e for e in edges if e["source"] in node_ids and e["target"] in node_ids]

    puppeteer_txs = [
        {
            "wallet_id": tx["from_wallet"],
            "timestamp": tx["timestamp_utc"],
            "amount": tx["value_usd"],
        }
        for tx in txs
    ]
    clusters = detect_puppeteer_clusters(puppeteer_txs, time_window_seconds=2) if puppeteer_txs else []

    return {
        "nodes": nodes,
        "edges": edges,
        "summary": payload["summary"],
        "dormancy": dormancy["summary"],
        "puppeteer_clusters": clusters,
        "meta": {
            "role_filter": role,
        },
    }


def _correlation_timeline_handler(
    include_neutral: bool = False,
    severity: Optional[str] = None,
    limit: int = 500,
) -> dict[str, Any] | JSONResponse:
    """
    Unified chronological timeline merging OSINT posts and blockchain transactions.
    Events are risk-scored and annotated with suspect correlation context.
    """
    try:
        posts = _cached_osint_posts()
        txs = _cached_chain_txs()
    except FileNotFoundError as exc:
        return _handle_missing(exc)

    timeline = build_timeline(posts, txs, include_neutral=include_neutral)
    events = timeline["events"]

    if severity:
        events = [e for e in events if e.get("severity", "").upper() == severity.upper()]

    events = events[:limit]

    return {
        "events": events,
        "stats": timeline["stats"],
        "metadata": timeline["metadata"],
        "suspect_rank": timeline["suspect_rank"],
        "meta": {
            "severity_filter": severity,
            "include_neutral": include_neutral,
            "returned_events": len(events),
        },
    }


def _suspects_leaderboard_handler(
    top_n: int = 10,
) -> dict[str, Any] | JSONResponse:
    """
    Ranked suspect leaderboard with composite probability scores,
    sleep window evidence, and best blockchain wallet match.
    """
    try:
        posts = _cached_osint_posts()
        txs = _cached_chain_txs()
    except FileNotFoundError as exc:
        return _handle_missing(exc)

    result = run_correlation(posts, txs)
    top = result["suspects"][:top_n]

    return {
        "leaderboard": top,
        "global_match": result["global_match"],
        "wallet_matches": result["wallet_matches"],
        "metadata": result["metadata"],
        "meta": {
            "top_n": top_n,
        },
    }


# ── Routes: dual registration (/ and /api/v1/) ────────────────────────────────

@app.get("/health", tags=["Meta"])
@app.get("/api/v1/health", tags=["Meta"])
def health() -> dict[str, str]:
    return _health_handler()


@app.get("/osint/feed", tags=["OSINT"])
@app.get("/api/v1/osint/feed", tags=["OSINT"])
def osint_feed(
    flagged_only: bool = Query(False, description="Return only flagged (boast/panic) posts"),
    author: Optional[str] = Query(None, description="Filter by suspect handle"),
    limit: int = Query(100, ge=1, le=1000, description="Max posts to return"),
) -> dict[str, Any]:
    return _osint_feed_handler(flagged_only=flagged_only, author=author, limit=limit)


@app.get("/blockchain/nodes", tags=["Blockchain"])
@app.get("/api/v1/blockchain/nodes", tags=["Blockchain"])
def blockchain_nodes(
    role: Optional[str] = Query(None, description="Filter by role: exploit_root|mixer|exit"),
) -> dict[str, Any]:
    return _blockchain_nodes_handler(role=role)


@app.get("/correlation/timeline", tags=["Correlation"])
@app.get("/api/v1/correlation/timeline", tags=["Correlation"])
def correlation_timeline(
    include_neutral: bool = Query(False, description="Include neutral OSINT posts"),
    severity: Optional[str] = Query(None, description="Filter by severity: LOW|MEDIUM|HIGH|CRITICAL"),
    limit: int = Query(500, ge=1, le=5000, description="Max timeline events to return"),
) -> dict[str, Any]:
    return _correlation_timeline_handler(include_neutral=include_neutral, severity=severity, limit=limit)


@app.get("/suspects/leaderboard", tags=["Correlation"])
@app.get("/api/v1/suspects/leaderboard", tags=["Correlation"])
def suspects_leaderboard(
    top_n: int = Query(10, ge=1, le=100, description="Number of top suspects to return"),
) -> dict[str, Any]:
    return _suspects_leaderboard_handler(top_n=top_n)


# ── Simulation & Live Attack Endpoints ────────────────────────────────────────

@app.post("/attack/launch", tags=["Simulation"])
@app.post("/api/v1/attack/launch", tags=["Simulation"])
def attack_launch(
    payload: AttackLaunchRequest = AttackLaunchRequest(),
) -> dict[str, Any]:
    """Launch dynamic synthetic attack and immediately update live state."""
    return simulation_engine.launch_attack(payload)


@app.get("/alerts/latest", response_model=AlertStatusResponse, tags=["Alerts"])
@app.get("/api/v1/alerts/latest", response_model=AlertStatusResponse, tags=["Alerts"])
def alerts_latest() -> dict[str, Any]:
    """Return real-time breach alert state."""
    return simulation_engine.get_alert_status()


@app.post("/simulation/reset", tags=["Simulation"])
@app.post("/api/v1/simulation/reset", tags=["Simulation"])
def simulation_reset() -> dict[str, Any]:
    """Reset simulation engine back to baseline static state."""
    return simulation_engine.reset()


# ── MuleTrace India Endpoints (Live Executable Engine) ───────────────────────

class MuleAnalyzeRequest(BaseModel):
    scenario: str = "common_synthetic"
    risk_threshold: int | None = Field(default=None, ge=10, le=95)
    pass_through_cutoff: float | None = Field(default=None, ge=0.1, le=1.0)
    rapid_window_seconds: int | None = Field(default=None, ge=10, le=600)
    shared_device_weight: int | None = Field(default=None, ge=0, le=60)
    fan_min_txs: int | None = Field(default=None, ge=2, le=10)
    fan_weight: int | None = Field(default=None, ge=0, le=60)


class MuleInjectTxRequest(BaseModel):
    scenario: str = "common_synthetic"
    from_account: str
    to_account: str
    amount_inr: float = Field(gt=0)
    device_id: str = "DEV-9921"
    beneficiary_id: str = "BEN-VPA-77"
    channel: str = "UPI"
    delay_seconds: int = Field(default=35, ge=1, le=3600)


class MulePlaybookRequest(BaseModel):
    scenario: str = "common_synthetic"
    playbook_id: str


class MuleVerdictRequest(BaseModel):
    scenario: str = "common_synthetic"
    account_id: str
    verdict: str | None = None  # 'escalated' | 'false_positive' | 'clear' | None


class MuleUploadRequest(BaseModel):
    scenario: str = "common_synthetic"
    format: str = "csv"  # 'csv' | 'json'
    content: str


def _build_mule_response(scenario: str) -> dict[str, Any]:
    override = simulation_engine._simulated_mule_scenario if (
        simulation_engine.is_under_attack
        and simulation_engine._simulated_mule_scenario is not None
        and scenario in ("common_synthetic", simulation_engine._simulated_mule_scenario.get("scenario"))
    ) else None
    graph_data = mule_session.get_graph(scenario=scenario, override_graph=override)
    cfg = mule_session.get_config(scenario)
    verdicts = mule_session.get_verdicts(scenario)
    analysis = analyze_mule_network(graph_data, config=cfg, analyst_verdicts=verdicts)
    metrics = evaluate_detection(graph_data["accounts"], analysis["alerts"])
    return {
        **graph_data,
        "alerts": analysis["alerts"],
        "cleared_accounts": analysis["cleared_accounts"],
        "metrics": metrics,
        "active_config": analysis["applied_config"],
        "default_config": DEFAULT_CONFIG,
        "analyst_verdicts": verdicts,
        "event_log": mule_session.get_event_log(scenario),
        "review_notice": analysis["review_notice"],
    }


@app.get("/mule/scenarios", tags=["MuleTrace"])
@app.get("/api/v1/mule/scenarios", tags=["MuleTrace"])
def mule_scenarios() -> dict[str, Any]:
    """List available synthetic transaction graph scenarios."""
    return {"scenarios": SCENARIO_CATALOG}


@app.get("/mule/graph", tags=["MuleTrace"])
@app.get("/api/v1/mule/graph", tags=["MuleTrace"])
def mule_graph(
    scenario: str = Query("common_synthetic", description="Scenario ID"),
) -> dict[str, Any]:
    """Return full live transaction graph, explainable alerts, cleared accounts, metrics, config, and event log."""
    return _build_mule_response(scenario)


@app.post("/mule/analyze", tags=["MuleTrace"])
@app.post("/api/v1/mule/analyze", tags=["MuleTrace"])
def mule_analyze(payload: MuleAnalyzeRequest) -> dict[str, Any]:
    """Update tunable detection parameters (What-If Lab) and re-run detection live."""
    overrides = payload.model_dump(exclude={"scenario"}, exclude_none=True)
    mule_session.update_config(payload.scenario, overrides)
    return _build_mule_response(payload.scenario)


@app.post("/mule/inject-tx", tags=["MuleTrace"])
@app.post("/api/v1/mule/inject-tx", tags=["MuleTrace"])
def mule_inject_tx(payload: MuleInjectTxRequest) -> dict[str, Any]:
    """Inject a live UPI/IMPS/NEFT transfer and re-evaluate the graph immediately."""
    before_alerts = {a["account_id"] for a in _build_mule_response(payload.scenario)["alerts"]}
    tx = mule_session.inject_transfer(
        scenario=payload.scenario,
        from_account=payload.from_account.strip().upper(),
        to_account=payload.to_account.strip().upper(),
        amount_inr=payload.amount_inr,
        device_id=payload.device_id.strip().upper(),
        beneficiary_id=payload.beneficiary_id.strip().upper(),
        channel=payload.channel.strip().upper(),
        delay_seconds=payload.delay_seconds,
    )
    after = _build_mule_response(payload.scenario)
    newly_flagged = [a["account_id"] for a in after["alerts"] if a["account_id"] not in before_alerts]
    return {**after, "injected_tx": tx, "newly_flagged_accounts": newly_flagged}


@app.post("/mule/playbook", tags=["MuleTrace"])
@app.post("/api/v1/mule/playbook", tags=["MuleTrace"])
def mule_playbook(payload: MulePlaybookRequest) -> dict[str, Any]:
    """Execute a one-click live attack playbook on the active graph."""
    before_alerts = {a["account_id"] for a in _build_mule_response(payload.scenario)["alerts"]}
    try:
        pb = mule_session.run_playbook(payload.scenario, payload.playbook_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    after = _build_mule_response(payload.scenario)
    newly_flagged = [a["account_id"] for a in after["alerts"] if a["account_id"] not in before_alerts]
    return {**after, "playbook_result": pb, "newly_flagged_accounts": newly_flagged}


@app.post("/mule/verdict", tags=["MuleTrace"])
@app.post("/api/v1/mule/verdict", tags=["MuleTrace"])
def mule_verdict(payload: MuleVerdictRequest) -> dict[str, Any]:
    """Apply or clear an analyst verdict ('escalated' | 'false_positive' | 'clear') and re-score live."""
    if payload.verdict not in (None, "clear", "escalated", "false_positive"):
        raise HTTPException(status_code=400, detail="verdict must be escalated, false_positive, or clear")
    mule_session.set_verdict(payload.scenario, payload.account_id, payload.verdict)
    return _build_mule_response(payload.scenario)


@app.post("/mule/upload", tags=["MuleTrace"])
@app.post("/api/v1/mule/upload", tags=["MuleTrace"])
def mule_upload(payload: MuleUploadRequest) -> dict[str, Any]:
    """Upload a custom CSV or JSON transaction graph directly into the live engine."""
    import json as _json
    try:
        if payload.format.lower() == "json":
            parsed = _json.loads(payload.content)
            if not isinstance(parsed, dict) or "accounts" not in parsed or "transfers" not in parsed:
                raise ValueError("JSON must contain 'accounts' and 'transfers' arrays.")
            parsed.setdefault("scenario", payload.scenario)
            parsed.setdefault("scenario_meta", {"name": "Uploaded JSON Graph", "description": "Custom uploaded transaction graph."})
            parsed.setdefault("devices", [])
            parsed.setdefault("beneficiaries", [])
            mule_session.set_graph(payload.scenario, parsed, reason="json_upload")
        else:
            mule_session.load_csv_transfers(payload.scenario, payload.content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return _build_mule_response(payload.scenario)


@app.get("/mule/trace/{account_id}", tags=["MuleTrace"])
@app.get("/api/v1/mule/trace/{account_id}", tags=["MuleTrace"])
def mule_trace(
    account_id: str,
    scenario: str = Query("common_synthetic", description="Scenario ID"),
) -> dict[str, Any]:
    """Trace chronological downstream money trail from an account."""
    graph_data = mule_session.get_graph(scenario=scenario)
    return trace_downstream_trail(account_id, graph_data.get("transfers", []))


@app.post("/mule/reset", tags=["MuleTrace"])
@app.post("/api/v1/mule/reset", tags=["MuleTrace"])
def mule_reset(scenario: str = Query("common_synthetic", description="Scenario ID")) -> dict[str, Any]:
    """Reset the live MuleTrace scenario back to its clean synthetic baseline."""
    mule_session.reset(scenario)
    return _build_mule_response(scenario)


@app.get("/mule/alerts", tags=["MuleTrace"])
@app.get("/api/v1/mule/alerts", tags=["MuleTrace"])
def mule_alerts(
    scenario: str = Query("common_synthetic", description="Scenario ID"),
) -> dict[str, Any]:
    """Return prioritised account-behaviour alerts and cleared legitimate accounts."""
    full = _build_mule_response(scenario)
    return {
        "scenario": full["scenario"],
        "alerts": full["alerts"],
        "cleared_accounts": full["cleared_accounts"],
        "metrics": full["metrics"],
        "active_config": full["active_config"],
        "review_notice": full["review_notice"],
    }


@app.get("/mule/alert/{account_id}", tags=["MuleTrace"])
@app.get("/api/v1/mule/alert/{account_id}", tags=["MuleTrace"])
def mule_alert_detail(
    account_id: str,
    scenario: str = Query("common_synthetic", description="Scenario ID"),
) -> dict[str, Any]:
    """Return plain-language reasons and supporting context for a single account."""
    full = _build_mule_response(scenario)
    all_items = full["alerts"] + full["cleared_accounts"]
    item = next((x for x in all_items if x["account_id"] == account_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
    return item


@app.get("/mule/case-summary/{account_id}", tags=["MuleTrace"])
@app.get("/api/v1/mule/case-summary/{account_id}", tags=["MuleTrace"])
def mule_case_summary(
    account_id: str,
    scenario: str = Query("common_synthetic", description="Scenario ID"),
) -> dict[str, Any]:
    """Auto-generate an investigator case summary for the selected account."""
    graph_data = mule_session.get_graph(scenario=scenario)
    analysis = analyze_mule_network(
        graph_data,
        config=mule_session.get_config(scenario),
        analyst_verdicts=mule_session.get_verdicts(scenario),
    )
    summary = generate_case_summary(account_id, graph_data, analysis)
    if "error" in summary:
        raise HTTPException(status_code=404, detail=summary["error"])
    return summary


@app.get("/mule/export/{account_id}", tags=["MuleTrace"])
@app.get("/api/v1/mule/export/{account_id}", tags=["MuleTrace"])
def mule_export_graph(
    account_id: str,
    scenario: str = Query("common_synthetic", description="Scenario ID"),
    format: str = Query("json", description="Export format: json or graphml"),
) -> Any:
    """Export the suspicious connected network around an account as JSON or GraphML."""
    graph_data = mule_session.get_graph(scenario=scenario)
    analysis = analyze_mule_network(
        graph_data,
        config=mule_session.get_config(scenario),
        analyst_verdicts=mule_session.get_verdicts(scenario),
    )
    exported = export_subgraph(account_id, graph_data, analysis, fmt=format)
    if isinstance(exported, dict) and "error" in exported:
        raise HTTPException(status_code=404, detail=exported["error"])
    if format.lower() == "graphml":
        return Response(
            content=exported,
            media_type="application/xml",
            headers={"Content-Disposition": f'attachment; filename="muletrace_{account_id}.graphml"'},
        )
    return JSONResponse(
        content=exported,
        headers={"Content-Disposition": f'attachment; filename="muletrace_{account_id}.json"'},
    )


# ── Dev entry point ────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.api.main:app", host="0.0.0.0", port=8000, reload=True)
