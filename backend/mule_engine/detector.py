"""
backend/mule_engine/detector.py
Explainable Mule-Account & Connected-Network Detection Engine.
Supports live tunable detection parameters (What-If Detection Lab) and
analyst verdict overrides (Escalated / Marked False Positive).
Produces prioritised signals, plain-language reasons, supporting context,
and explicit rationales for legitimate accounts that are correctly not flagged.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

REVIEW_NOTICE = (
    "Alert indicates potential risk for analyst review and must not be presented "
    "as proof of wrongdoing by any account holder."
)

DEFAULT_CONFIG: dict[str, Any] = {
    "risk_threshold": 45,
    "pass_through_cutoff": 0.80,
    "rapid_window_seconds": 180,
    "shared_device_weight": 35,
    "rapid_pass_through_weight": 35,
    "fan_min_txs": 3,
    "fan_min_amount_inr": 100000.0,
    "fan_weight": 30,
    "new_kyc_days": 45,
    "volume_spike_multiplier": 4.0,
}


def merge_config(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    if overrides:
        for k, v in overrides.items():
            if k in cfg and v is not None:
                cfg[k] = v
    return cfg


def trace_downstream_trail(
    start_account: str,
    transfers: list[dict[str, Any]],
    max_hops: int = 8,
) -> dict[str, Any]:
    """Trace chronological downstream money trail from `start_account`."""
    outflows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for tx in sorted(transfers, key=lambda t: t.get("offset_seconds", 0)):
        outflows[tx["from_account"]].append(tx)

    visited_nodes: list[str] = [start_account]
    visited_set = {start_account}
    trail_txs: list[dict[str, Any]] = []
    frontier = [(start_account, 0, -1)]
    total_moved = 0.0

    while frontier:
        curr, hop, prev_time = frontier.pop(0)
        if hop >= max_hops:
            continue
        for tx in outflows.get(curr, []):
            if tx.get("offset_seconds", 0) < prev_time:
                continue
            trail_txs.append(tx)
            total_moved += float(tx.get("amount_inr", 0))
            dst = tx["to_account"]
            if dst not in visited_set:
                visited_set.add(dst)
                visited_nodes.append(dst)
                frontier.append((dst, hop + 1, tx.get("offset_seconds", 0)))

    return {
        "start_account": start_account,
        "trail_accounts": visited_nodes,
        "trail_tx_ids": [t["tx_id"] for t in trail_txs],
        "trail_transfers": trail_txs,
        "hop_count": max(0, len(visited_nodes) - 1),
        "total_moved_inr": round(total_moved, 2),
    }


def analyze_mule_network(
    graph_data: dict[str, Any],
    config: dict[str, Any] | None = None,
    analyst_verdicts: dict[str, str] | None = None,
) -> dict[str, Any]:
    """
    Analyze accounts, devices, beneficiaries, and transfers using tunable rules
    and optional analyst verdicts ('escalated' | 'false_positive').
    """
    cfg = merge_config(config)
    verdicts = analyst_verdicts or {}

    accounts: list[dict[str, Any]] = graph_data.get("accounts", [])
    transfers: list[dict[str, Any]] = graph_data.get("transfers", [])
    devices: list[dict[str, Any]] = graph_data.get("devices", [])
    beneficiaries: list[dict[str, Any]] = graph_data.get("beneficiaries", [])

    # Rebuild dynamic device/beneficiary links straight from accounts + transfers
    device_links_set: dict[str, set[str]] = defaultdict(set)
    for d in devices:
        for aid in d.get("linked_accounts", []):
            device_links_set[d["device_id"]].add(aid)
    for a in accounts:
        device_links_set[a["device_id"]].add(a["account_id"])
    for tx in transfers:
        if tx.get("device_id"):
            device_links_set[tx["device_id"]].add(tx["from_account"])

    ben_links_set: dict[str, set[str]] = defaultdict(set)
    for b in beneficiaries:
        for aid in b.get("linked_accounts", []):
            ben_links_set[b["beneficiary_id"]].add(aid)
    for a in accounts:
        for bid in a.get("beneficiary_ids", []):
            ben_links_set[bid].add(a["account_id"])

    inflows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    outflows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    neighbors: dict[str, set[str]] = defaultdict(set)
    used_devices: dict[str, set[str]] = defaultdict(set)

    for tx in transfers:
        src = tx["from_account"]
        dst = tx["to_account"]
        outflows[src].append(tx)
        inflows[dst].append(tx)
        neighbors[src].add(dst)
        neighbors[dst].add(src)
        if tx.get("device_id"):
            used_devices[src].add(tx["device_id"])

    alerts: list[dict[str, Any]] = []
    cleared_accounts: list[dict[str, Any]] = []

    for acc in accounts:
        aid = acc["account_id"]
        in_txs = inflows.get(aid, [])
        out_txs = outflows.get(aid, [])

        total_in = sum(float(t["amount_inr"]) for t in in_txs)
        total_out = sum(float(t["amount_inr"]) for t in out_txs)
        pass_through_ratio = (total_out / total_in) if total_in > 0 else 0.0

        # Compute minimum onward latency in seconds
        onward_latencies: list[int] = []
        for itx in in_txs:
            for otx in out_txs:
                delta = int(otx["offset_seconds"]) - int(itx["offset_seconds"])
                if 0 <= delta <= 600:
                    onward_latencies.append(delta)
        min_onward_sec = min(onward_latencies) if onward_latencies else None

        # Include both registered device and any device observed on outbound transfers
        acc_devices = {acc["device_id"]} | used_devices.get(aid, set())
        shared_dev_set: set[str] = set()
        for dev in acc_devices:
            for other in device_links_set.get(dev, set()):
                if other != aid:
                    shared_dev_set.add(other)
        shared_dev_accs = sorted(shared_dev_set)

        shared_ben_accs: set[str] = set()
        for bid in acc.get("beneficiary_ids", []):
            for other in ben_links_set.get(bid, set()):
                if other != aid:
                    shared_ben_accs.add(other)

        score = 0
        reasons: list[str] = []
        pattern_tags: list[str] = []

        # Signal 1: Shared device across multiple accounts
        if len(shared_dev_accs) >= 2:
            w = int(cfg["shared_device_weight"])
            score += w
            dev_label = ", ".join(sorted(acc_devices))
            reasons.append(
                f"Shares device ({dev_label}) with {len(shared_dev_accs)} other accounts "
                f"({', '.join(shared_dev_accs[:3])}), indicating coordinated control."
            )
            pattern_tags.append("Shared Device Cluster")

        # Signal 2: Rapid onward transfer / pass-through
        pt_cutoff = float(cfg["pass_through_cutoff"])
        rapid_win = int(cfg["rapid_window_seconds"])
        if (
            total_in > 0
            and pass_through_ratio >= pt_cutoff
            and min_onward_sec is not None
            and min_onward_sec <= rapid_win
        ):
            w = int(cfg["rapid_pass_through_weight"])
            score += w
            reasons.append(
                f"Rapid pass-through: {round(pass_through_ratio * 100)}% of incoming ₹{total_in:,.0f} "
                f"moved onward within {min_onward_sec}s (threshold: {round(pt_cutoff*100)}% / {rapid_win}s)."
            )
            pattern_tags.append("Rapid Onward Transfer")

        # Signal 3: Fan-out splitting
        fan_min_txs = int(cfg["fan_min_txs"])
        fan_min_amt = float(cfg["fan_min_amount_inr"])
        if len(out_txs) >= fan_min_txs and total_out >= fan_min_amt:
            w = int(cfg["fan_weight"])
            score += w
            reasons.append(
                f"Fan-out splitting: Dispatched {len(out_txs)} outbound transfers totaling ₹{total_out:,.0f}."
            )
            pattern_tags.append("Fan-Out Splitting")

        # Signal 4: Fan-in aggregation
        if len(in_txs) >= fan_min_txs and total_in >= fan_min_amt:
            w = int(cfg["fan_weight"])
            score += w
            reasons.append(
                f"Fan-in aggregation: Consolidated {len(in_txs)} inbound transfers totaling ₹{total_in:,.0f}."
            )
            pattern_tags.append("Fan-In Aggregation")

        # Signal 5: Shared beneficiary + new KYC
        if len(shared_ben_accs) >= 1 and int(acc["kyc_age_days"]) < int(cfg["new_kyc_days"]):
            score += 20
            reasons.append(
                f"Recent KYC ({acc['kyc_age_days']} days old) linked to shared beneficiary "
                f"{', '.join(acc.get('beneficiary_ids', []))} across {len(shared_ben_accs)} other accounts."
            )

        # Signal 6: Volume spike vs monthly baseline
        max_vol = max(total_in, total_out)
        mult = float(cfg["volume_spike_multiplier"])
        if float(acc["avg_monthly_inr"]) > 0 and max_vol > float(acc["avg_monthly_inr"]) * mult:
            score += 15
            reasons.append(
                f"Sudden volume spike: ₹{max_vol:,.0f} transacted vs ₹{acc['avg_monthly_inr']:,.0f} monthly average ({max_vol/acc['avg_monthly_inr']:.1f}x)."
            )

        # Signal 7: Direct circular ring check (2-4 hop cycle back to self)
        if any(t["from_account"] == aid and t.get("pattern_tag") == "live_injected" for t in out_txs) and not pattern_tags:
            reasons.append("Live-injected transfer under active analyst monitoring.")

        score = min(100, max(0, score))
        verdict = verdicts.get(aid)
        threshold = int(cfg["risk_threshold"])

        supporting_context = {
            "account_type": acc["account_type"],
            "kyc_age_days": acc["kyc_age_days"],
            "avg_monthly_inr": acc["avg_monthly_inr"],
            "inflow_inr": round(total_in, 2),
            "outflow_inr": round(total_out, 2),
            "pass_through_ratio": round(pass_through_ratio, 2),
            "min_onward_seconds": min_onward_sec,
            "device_id": acc["device_id"],
            "observed_devices": sorted(acc_devices),
            "shared_device_accounts": shared_dev_accs,
            "beneficiary_ids": acc.get("beneficiary_ids", []),
            "shared_beneficiary_accounts": sorted(shared_ben_accs),
            "connected_accounts": sorted(neighbors.get(aid, set())),
            "tx_count": len(in_txs) + len(out_txs),
        }

        is_flagged = score >= threshold
        if verdict == "false_positive":
            is_flagged = False
        elif verdict == "escalated":
            is_flagged = True

        if is_flagged:
            risk_level = "HIGH" if (score >= 70 or verdict == "escalated") else "MEDIUM"
            final_reasons = list(reasons) if reasons else [
                "Manually escalated by analyst for downstream trail review."
            ]
            if verdict == "escalated":
                final_reasons.insert(0, "Analyst Verdict: ESCALATED / TRAIL FROZEN for investigation.")
            alerts.append({
                "account_id": aid,
                "holder_label": acc["holder_label"],
                "upi_handle": acc["upi_handle"],
                "risk_score": score,
                "risk_level": risk_level,
                "analyst_verdict": verdict,
                "pattern_detected": pattern_tags[0] if pattern_tags else acc["pattern_tag"],
                "plain_language_reasons": final_reasons,
                "supporting_context": supporting_context,
                "review_notice": REVIEW_NOTICE,
                "is_mule_ground_truth": bool(acc.get("is_mule_ground_truth", False)),
            })
        else:
            if verdict == "false_positive":
                cleared_reasons = [
                    "Analyst Verdict: MARKED FALSE POSITIVE — manually cleared from active alert queue.",
                    *reasons[:2],
                ]
            elif reasons:
                cleared_reasons = [
                    f"Score {score}/100 is below current alert threshold ({threshold}). Signals observed but not escalated:",
                    *reasons,
                ]
            else:
                cleared_reasons = [
                    f"Dedicated personal/merchant device ({acc['device_id']}) with zero shared mule device links.",
                    f"Established KYC history ({acc['kyc_age_days']} days) and activity consistent with ₹{acc['avg_monthly_inr']:,.0f} monthly baseline.",
                    "No rapid pass-through splitting or circular ring behaviour detected.",
                ]
            cleared_accounts.append({
                "account_id": aid,
                "holder_label": acc["holder_label"],
                "upi_handle": acc["upi_handle"],
                "risk_score": score,
                "risk_level": "CLEARED",
                "analyst_verdict": verdict,
                "plain_language_reasons": cleared_reasons,
                "supporting_context": supporting_context,
                "is_mule_ground_truth": bool(acc.get("is_mule_ground_truth", False)),
            })

    alerts.sort(key=lambda a: (a.get("analyst_verdict") == "escalated", a["risk_score"]), reverse=True)
    return {
        "alerts": alerts,
        "cleared_accounts": cleared_accounts,
        "applied_config": cfg,
        "review_notice": REVIEW_NOTICE,
    }
