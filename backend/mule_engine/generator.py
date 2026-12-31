"""
backend/mule_engine/generator.py
Synthetic Labeled Indian Digital-Payment / UPI Transaction Graph Generator.
Generates accounts, devices, beneficiaries, and timestamped transfers with
injected mule rings, fan-out splitting, fan-in aggregation, rapid onward
transfers, and legitimate baseline accounts.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

SCENARIO_CATALOG: dict[str, dict[str, str]] = {
    "common_synthetic": {
        "name": "Common Synthetic Graph (All Patterns)",
        "description": "Balanced synthetic dataset with injected mule ring, fan-out, fan-in, rapid onward, and legitimate accounts.",
    },
    "mule_ring": {
        "name": "Coordinated Mule Ring",
        "description": "Circular multi-hop fund movement across 4 accounts sharing a single device and beneficiary.",
    },
    "fan_out": {
        "name": "Fan-Out (Splitting)",
        "description": "Single mule hub splitting scam proceeds across 5 exit accounts within 3 minutes.",
    },
    "fan_in": {
        "name": "Fan-In (Aggregation)",
        "description": "Multiple feeder accounts consolidating small UPI transfers into a central aggregator.",
    },
    "rapid_onward": {
        "name": "Rapid Onward Transfer",
        "description": "Newly KYC'd dormant account receiving a large credit and forwarding 96% within 90 seconds.",
    },
}


def _iso(base: datetime, offset_seconds: int) -> str:
    return (base + timedelta(seconds=offset_seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")


def generate_mule_scenario(
    scenario: str = "common_synthetic",
    custom_alias: str | None = None,
    custom_amount_inr: float | None = None,
    custom_splits: int = 5,
) -> dict[str, Any]:
    """
    Generate a deterministic synthetic labeled transaction graph for the given scenario.
    """
    if scenario not in SCENARIO_CATALOG:
        scenario = "common_synthetic"

    base_time = datetime(2026, 12, 30, 14, 10, 0, tzinfo=timezone.utc)
    accounts: list[dict[str, Any]] = []
    transfers: list[dict[str, Any]] = []
    tx_counter = 1

    def add_acc(
        acc_id: str,
        label: str,
        acc_type: str,
        kyc_age_days: int,
        avg_monthly_inr: float,
        device_id: str,
        beneficiary_ids: list[str],
        is_mule: bool,
        pattern_tag: str,
        upi_handle: str,
    ) -> None:
        accounts.append({
            "account_id": acc_id,
            "holder_label": label,
            "account_type": acc_type,
            "kyc_age_days": kyc_age_days,
            "avg_monthly_inr": avg_monthly_inr,
            "device_id": device_id,
            "beneficiary_ids": beneficiary_ids,
            "is_mule_ground_truth": is_mule,
            "pattern_tag": pattern_tag,
            "upi_handle": upi_handle,
        })

    def add_tx(
        from_acc: str,
        to_acc: str,
        amount_inr: float,
        offset_sec: int,
        channel: str,
        device_id: str,
        beneficiary_id: str,
        hop_level: int,
        pattern_tag: str,
    ) -> None:
        nonlocal tx_counter
        transfers.append({
            "tx_id": f"UPI-{tx_counter:04d}",
            "from_account": from_acc,
            "to_account": to_acc,
            "amount_inr": round(amount_inr, 2),
            "timestamp_utc": _iso(base_time, offset_sec),
            "offset_seconds": offset_sec,
            "channel": channel,
            "device_id": device_id,
            "beneficiary_id": beneficiary_id,
            "hop_level": hop_level,
            "pattern_tag": pattern_tag,
        })
        tx_counter += 1

    # ── 1. Legitimate Baseline Accounts (always present for FPR / precision-recall) ──
    legit_specs = [
        ("ACC-LEGIT-001", "Salaried Professional (A)", "salary", 1420, 68000.0, "DEV-1001", ["BEN-RENT-01"], "aarav.sharma@okaxis"),
        ("ACC-LEGIT-002", "Kirana Merchant (B)", "merchant", 980, 145000.0, "DEV-1002", ["BEN-WHOLESALE-02"], "sharma.kirana@ybl"),
        ("ACC-LEGIT-003", "Freelance Designer (C)", "savings", 610, 52000.0, "DEV-1003", ["BEN-UTIL-03"], "meera.design@oksbi"),
        ("ACC-LEGIT-004", "Medical Pharmacy (D)", "merchant", 1850, 210000.0, "DEV-1004", ["BEN-PHARMA-04"], "city.meds@paytm"),
        ("ACC-LEGIT-005", "IT Employee (E)", "salary", 1100, 95000.0, "DEV-1005", ["BEN-SIP-05"], "rohan.tech@okicici"),
        ("ACC-LEGIT-006", "University Student (F)", "savings", 430, 18000.0, "DEV-1006", ["BEN-CANTEEN-06"], "priya.edu@ybl"),
    ]
    for idx, (aid, lbl, atype, kyc, avg_m, dev, bens, upi) in enumerate(legit_specs):
        add_acc(aid, lbl, atype, kyc, avg_m, dev, bens, False, "legitimate", upi)

    # Normal spaced-out legitimate transactions (never rapid pass-through)
    add_tx("ACC-LEGIT-001", "ACC-LEGIT-002", 1450.0, 120, "UPI", "DEV-1001", "BEN-RENT-01", 0, "legitimate")
    add_tx("ACC-LEGIT-005", "ACC-LEGIT-004", 2200.0, 480, "UPI", "DEV-1005", "BEN-PHARMA-04", 0, "legitimate")
    add_tx("ACC-LEGIT-003", "ACC-LEGIT-002", 850.0, 900, "UPI", "DEV-1003", "BEN-UTIL-03", 0, "legitimate")
    add_tx("ACC-LEGIT-006", "ACC-LEGIT-004", 420.0, 1500, "UPI", "DEV-1006", "BEN-CANTEEN-06", 0, "legitimate")

    # ── 2. Mule Ring Pattern ──
    if scenario in ("common_synthetic", "mule_ring"):
        ring_amt = custom_amount_inr if (custom_amount_inr and scenario == "mule_ring") else 320000.0
        ring_label = custom_alias or "Mule Ring Node"
        ring_ids = ["ACC-MULE-101", "ACC-MULE-102", "ACC-MULE-103", "ACC-MULE-104"]
        for i, rid in enumerate(ring_ids):
            add_acc(
                rid,
                f"{ring_label} #{i+1}",
                "mule_suspect",
                18 + i * 3,
                12000.0,
                "DEV-9921",  # Shared device across entire ring
                ["BEN-VPA-77"],
                True,
                "mule_ring",
                f"ring{i+1}.pay@ybl",
            )
        # Circular rapid transfers
        add_tx("ACC-MULE-101", "ACC-MULE-102", ring_amt, 30, "IMPS", "DEV-9921", "BEN-VPA-77", 0, "mule_ring")
        add_tx("ACC-MULE-102", "ACC-MULE-103", ring_amt * 0.98, 75, "UPI", "DEV-9921", "BEN-VPA-77", 1, "mule_ring")
        add_tx("ACC-MULE-103", "ACC-MULE-104", ring_amt * 0.96, 120, "UPI", "DEV-9921", "BEN-VPA-77", 2, "mule_ring")
        add_tx("ACC-MULE-104", "ACC-MULE-101", ring_amt * 0.94, 165, "IMPS", "DEV-9921", "BEN-VPA-77", 3, "mule_ring")

    # ── 3. Fan-Out (Splitting) Pattern ──
    if scenario in ("common_synthetic", "fan_out"):
        total_split = custom_amount_inr if (custom_amount_inr and scenario == "fan_out") else 480000.0
        splits = max(3, min(8, custom_splits))
        hub_id = "ACC-MULE-201"
        add_acc(
            hub_id,
            custom_alias or "Scam Split Hub",
            "mule_suspect",
            14,
            9500.0,
            "DEV-8832",
            ["BEN-CASHOUT-88"],
            True,
            "fan_out",
            "joboffer.kyc@okaxis",
        )
        per_split = round(total_split * 0.95 / splits, 2)
        for i in range(splits):
            exit_id = f"ACC-MULE-20{i+2}"
            add_acc(
                exit_id,
                f"Split Exit Mule #{i+1}",
                "mule_suspect",
                21 + i,
                8000.0,
                "DEV-8832" if i < 3 else f"DEV-88{33+i}",
                ["BEN-CASHOUT-88"],
                True,
                "fan_out",
                f"exit.mule{i+1}@paytm",
            )
            add_tx(hub_id, exit_id, per_split, 200 + i * 25, "UPI", "DEV-8832", "BEN-CASHOUT-88", 1, "fan_out")

    # ── 4. Fan-In (Aggregation) Pattern ──
    if scenario in ("common_synthetic", "fan_in"):
        agg_id = "ACC-MULE-306"
        add_acc(
            agg_id,
            custom_alias or "Central Aggregator",
            "mule_suspect",
            19,
            15000.0,
            "DEV-4410",
            ["BEN-OTC-99"],
            True,
            "fan_in",
            "agg.vault@ybl",
        )
        for i in range(5):
            feeder_id = f"ACC-MULE-30{i+1}"
            add_acc(
                feeder_id,
                f"Feeder Mule #{i+1}",
                "mule_suspect",
                11 + i * 2,
                6000.0,
                "DEV-4410" if i < 3 else f"DEV-441{i}",
                ["BEN-OTC-99"],
                True,
                "fan_in",
                f"feeder{i+1}@oksbi",
            )
            add_tx(feeder_id, agg_id, 48000.0 + i * 1500, 320 + i * 20, "UPI", "DEV-4410", "BEN-OTC-99", 1, "fan_in")

    # ── 5. Rapid Onward Transfer Pattern ──
    if scenario in ("common_synthetic", "rapid_onward"):
        rapid_amt = custom_amount_inr if (custom_amount_inr and scenario == "rapid_onward") else 250000.0
        add_acc(
            "ACC-MULE-401",
            custom_alias or "Dormant Pass-Through",
            "mule_suspect",
            9,
            4000.0,
            "DEV-7701",
            ["BEN-FAST-55"],
            True,
            "rapid_onward",
            "fast.relay@okicici",
        )
        add_acc(
            "ACC-MULE-402",
            "Onward Sink Account",
            "mule_suspect",
            15,
            5500.0,
            "DEV-7702",
            ["BEN-FAST-55"],
            True,
            "rapid_onward",
            "sink.dest@ybl",
        )
        # Receives from legitimate/victim-like external source or ring and immediately forwards 96%
        add_tx("ACC-LEGIT-001", "ACC-MULE-401", rapid_amt, 400, "IMPS", "DEV-1001", "BEN-FAST-55", 0, "rapid_onward")
        add_tx("ACC-MULE-401", "ACC-MULE-402", rapid_amt * 0.96, 465, "IMPS", "DEV-7701", "BEN-FAST-55", 1, "rapid_onward")

    # Build device & beneficiary registries
    device_map: dict[str, dict[str, Any]] = {}
    ben_map: dict[str, dict[str, Any]] = {}
    for acc in accounts:
        dev_id = acc["device_id"]
        if dev_id not in device_map:
            device_map[dev_id] = {
                "device_id": dev_id,
                "device_model": "Android 14 / UPI SDK" if "99" in dev_id or "88" in dev_id or "44" in dev_id else "iOS / Android Personal",
                "linked_accounts": [],
            }
        device_map[dev_id]["linked_accounts"].append(acc["account_id"])

        for bid in acc["beneficiary_ids"]:
            if bid not in ben_map:
                ben_map[bid] = {"beneficiary_id": bid, "linked_accounts": []}
            ben_map[bid]["linked_accounts"].append(acc["account_id"])

    transfers.sort(key=lambda t: t["offset_seconds"])

    return {
        "scenario": scenario,
        "scenario_meta": SCENARIO_CATALOG[scenario],
        "accounts": accounts,
        "devices": list(device_map.values()),
        "beneficiaries": list(ben_map.values()),
        "transfers": transfers,
        "disclaimer": (
            "Synthetic benchmark dataset for investigative review. "
            "Alerts indicate potential risk and must not be presented as proof of wrongdoing by any account holder."
        ),
    }
