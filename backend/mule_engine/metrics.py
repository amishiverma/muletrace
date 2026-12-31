"""
backend/mule_engine/metrics.py
Computes Precision, Recall, and False-Alert Rate against synthetic ground truth.
"""

from __future__ import annotations

from typing import Any


def evaluate_detection(
    accounts: list[dict[str, Any]],
    alerts: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Evaluate flagged alerts against ground-truth `is_mule_ground_truth` labels.
    """
    flagged_ids = {a["account_id"] for a in alerts}

    tp = fp = fn = tn = 0
    for acc in accounts:
        aid = acc["account_id"]
        is_mule = bool(acc.get("is_mule_ground_truth", False))
        is_flagged = aid in flagged_ids

        if is_mule and is_flagged:
            tp += 1
        elif not is_mule and is_flagged:
            fp += 1
        elif is_mule and not is_flagged:
            fn += 1
        else:
            tn += 1

    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 1.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 1.0
    false_alert_rate = round(fp / (fp + tn), 4) if (fp + tn) > 0 else 0.0

    return {
        "precision": precision,
        "recall": recall,
        "false_alert_rate": false_alert_rate,
        "precision_pct": round(precision * 100, 1),
        "recall_pct": round(recall * 100, 1),
        "false_alert_rate_pct": round(false_alert_rate * 100, 1),
        "confusion_matrix": {
            "true_positives": tp,
            "false_positives": fp,
            "false_negatives": fn,
            "true_negatives": tn,
        },
        "total_accounts": len(accounts),
        "total_flagged": len(flagged_ids),
    }
