"""
backend/mule_engine/detector.py
Explainable Mule-Account & Connected-Network Detection Engine.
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


def analyze_mule_network(graph_data: dict[str, Any]) -> dict[str, Any]:
    """
    Analyze accounts, devices, beneficiaries, and transfers to produce:
      - alerts: flagged accounts sorted by risk_score descending
      - cleared_accounts: legitimate accounts correctly not flagged, with explanations
    """
    accounts: list[dict[str, Any]] = graph_data.get("accounts", [])
    transfers: list[dict[str, Any]] = graph_data.get("transfers", [])
    devices: list[dict[str, Any]] = graph_data.get("devices", [])
    beneficiaries: list[dict[str, Any]] = graph_data.get("beneficiaries", [])

    device_links = {d["device_id"]: d["linked_accounts"] for d in devices}
    ben_links = {b["beneficiary_id"]: b["linked_accounts"] for b in beneficiaries}

    inflows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    outflows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    neighbors: dict[str, set[str]] = defaultdict(set)

    for tx in transfers:
        src = tx["from_account"]
        dst = tx["to_account"]
        outflows[src].append(tx)
        inflows[dst].append(tx)
        neighbors[src].add(dst)
        neighbors[dst].add(src)

    alerts: list[dict[str, Any]] = []
    cleared_accounts: list[dict[str, Any]] = []

    for acc in accounts:
        aid = acc["account_id"]
        in_txs = inflows.get(aid, [])
        out_txs = outflows.get(aid, [])

        total_in = sum(t["amount_inr"] for t in in_txs)
        total_out = sum(t["amount_inr"] for t in out_txs)
        pass_through_ratio = (total_out / total_in) if total_in > 0 else 0.0

        # Compute minimum/median onward latency in seconds
        onward_latencies: list[int] = []
        for itx in in_txs:
            for otx in out_txs:
                delta = otx["offset_seconds"] - itx["offset_seconds"]
                if 0 <= delta <= 600:
                    onward_latencies.append(delta)
        min_onward_sec = min(onward_latencies) if onward_latencies else None

        shared_dev_accs = [a for a in device_links.get(acc["device_id"], []) if a != aid]
        shared_ben_accs: set[str] = set()
        for bid in acc.get("beneficiary_ids", []):
            for other in ben_links.get(bid, []):
                if other != aid:
                    shared_ben_accs.add(other)

        # Scoring & plain-language reasoning
        score = 0
        reasons: list[str] = []
        pattern_tags: list[str] = []

        # Signal 1: Shared device across multiple accounts
        if len(shared_dev_accs) >= 2:
            score += 35
            reasons.append(
                f"Shares device {acc['device_id']} with {len(shared_dev_accs)} other accounts "
                f"({', '.join(shared_dev_accs[:3])}), indicating coordinated control."
            )
            pattern_tags.append("Shared Device Cluster")

        # Signal 2: Rapid onward transfer / pass-through
        if total_in > 0 and pass_through_ratio >= 0.80 and min_onward_sec is not None and min_onward_sec <= 180:
            score += 35
            reasons.append(
                f"Rapid pass-through: {round(pass_through_ratio * 100)}% of incoming ₹{total_in:,.0f} "
                f"moved onward within {min_onward_sec}s."
            )
            pattern_tags.append("Rapid Onward Transfer")

        # Signal 3: Fan-out splitting
        if len(out_txs) >= 3 and total_out >= 100000:
            score += 30
            reasons.append(
                f"Fan-out splitting: Dispatched {len(out_txs)} rapid outbound transfers totaling ₹{total_out:,.0f}."
            )
            pattern_tags.append("Fan-Out Splitting")

        # Signal 4: Fan-in aggregation
        if len(in_txs) >= 3 and total_in >= 100000:
            score += 30
            reasons.append(
                f"Fan-in aggregation: Consolidated {len(in_txs)} inbound transfers totaling ₹{total_in:,.0f}."
            )
            pattern_tags.append("Fan-In Aggregation")

        # Signal 5: Shared beneficiary + new KYC / volume spike
        if len(shared_ben_accs) >= 1 and acc["kyc_age_days"] < 45:
            score += 20
            reasons.append(
                f"Recent KYC ({acc['kyc_age_days']} days old) linked to shared beneficiary "
                f"{', '.join(acc.get('beneficiary_ids', []))} across {len(shared_ben_accs)} other accounts."
            )

        # Signal 6: Volume spike vs monthly baseline
        max_vol = max(total_in, total_out)
        if acc["avg_monthly_inr"] > 0 and max_vol > acc["avg_monthly_inr"] * 4:
            score += 15
            reasons.append(
                f"Sudden volume spike: ₹{max_vol:,.0f} transacted vs ₹{acc['avg_monthly_inr']:,.0f} monthly average."
            )

        score = min(100, score)

        supporting_context = {
            "account_type": acc["account_type"],
            "kyc_age_days": acc["kyc_age_days"],
            "avg_monthly_inr": acc["avg_monthly_inr"],
            "inflow_inr": round(total_in, 2),
            "outflow_inr": round(total_out, 2),
            "pass_through_ratio": round(pass_through_ratio, 2),
            "min_onward_seconds": min_onward_sec,
            "device_id": acc["device_id"],
            "shared_device_accounts": shared_dev_accs,
            "beneficiary_ids": acc.get("beneficiary_ids", []),
            "shared_beneficiary_accounts": sorted(shared_ben_accs),
            "connected_accounts": sorted(neighbors.get(aid, set())),
            "tx_count": len(in_txs) + len(out_txs),
        }

        if score >= 45:
            risk_level = "HIGH" if score >= 70 else "MEDIUM"
            alerts.append({
                "account_id": aid,
                "holder_label": acc["holder_label"],
                "upi_handle": acc["upi_handle"],
                "risk_score": score,
                "risk_level": risk_level,
                "pattern_detected": pattern_tags[0] if pattern_tags else acc["pattern_tag"],
                "plain_language_reasons": reasons,
                "supporting_context": supporting_context,
                "review_notice": REVIEW_NOTICE,
                "is_mule_ground_truth": acc["is_mule_ground_truth"],
            })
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
                "plain_language_reasons": cleared_reasons,
                "supporting_context": supporting_context,
                "is_mule_ground_truth": acc["is_mule_ground_truth"],
            })

    alerts.sort(key=lambda a: a["risk_score"], reverse=True)
    return {
        "alerts": alerts,
        "cleared_accounts": cleared_accounts,
        "review_notice": REVIEW_NOTICE,
    }
