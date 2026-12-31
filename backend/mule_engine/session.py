"""
backend/mule_engine/session.py
In-memory live interactive MuleTrace session manager.
Supports:
  - Per-scenario live mutable graph state (inject custom transfers, playbooks, upload CSV/JSON)
  - Tunable detection config (What-If Detection Lab)
  - Analyst verdicts ('escalated' | 'false_positive') with instant metrics recalculation
  - Event log recording every live mutation for real-time UI feedback
"""

from __future__ import annotations

import copy
import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.mule_engine.detector import DEFAULT_CONFIG, merge_config
from backend.mule_engine.generator import generate_mule_scenario


class MuleLiveSession:
    def __init__(self) -> None:
        self._graphs: dict[str, dict[str, Any]] = {}
        self._configs: dict[str, dict[str, Any]] = {}
        self._verdicts: dict[str, dict[str, str]] = {}
        self._event_log: dict[str, list[dict[str, Any]]] = {}

    def get_graph(self, scenario: str, override_graph: dict[str, Any] | None = None) -> dict[str, Any]:
        if override_graph is not None and scenario not in self._graphs:
            return copy.deepcopy(override_graph)
        if scenario not in self._graphs:
            self._graphs[scenario] = generate_mule_scenario(scenario=scenario)
        return self._graphs[scenario]

    def set_graph(self, scenario: str, graph_data: dict[str, Any], reason: str = "custom_graph") -> dict[str, Any]:
        self._graphs[scenario] = graph_data
        self._verdicts.pop(scenario, None)
        self._log(scenario, reason, f"Loaded graph with {len(graph_data.get('accounts', []))} accounts & {len(graph_data.get('transfers', []))} transfers.")
        return self._graphs[scenario]

    def reset(self, scenario: str = "common_synthetic") -> dict[str, Any]:
        self._graphs[scenario] = generate_mule_scenario(scenario=scenario)
        self._configs[scenario] = dict(DEFAULT_CONFIG)
        self._verdicts[scenario] = {}
        self._event_log[scenario] = []
        self._log(scenario, "reset", f"Reset scenario '{scenario}' to clean synthetic baseline.")
        return self._graphs[scenario]

    def get_config(self, scenario: str) -> dict[str, Any]:
        return merge_config(self._configs.get(scenario))

    def update_config(self, scenario: str, overrides: dict[str, Any]) -> dict[str, Any]:
        merged = merge_config({**self.get_config(scenario), **overrides})
        self._configs[scenario] = merged
        self._log(
            scenario,
            "config_tuned",
            f"Threshold={merged['risk_threshold']}, PassThrough={round(merged['pass_through_cutoff']*100)}%, Window={merged['rapid_window_seconds']}s",
        )
        return merged

    def get_verdicts(self, scenario: str) -> dict[str, str]:
        return dict(self._verdicts.get(scenario, {}))

    def set_verdict(self, scenario: str, account_id: str, verdict: str | None) -> dict[str, str]:
        bucket = self._verdicts.setdefault(scenario, {})
        if verdict is None or verdict == "clear":
            bucket.pop(account_id, None)
            self._log(scenario, "verdict_cleared", f"Cleared analyst override on {account_id}.")
        else:
            bucket[account_id] = verdict
            label = "ESCALATED / FROZEN" if verdict == "escalated" else "FALSE POSITIVE"
            self._log(scenario, "verdict", f"{account_id} marked as {label} by analyst.")
        return dict(bucket)

    def get_event_log(self, scenario: str) -> list[dict[str, Any]]:
        return list(reversed(self._event_log.get(scenario, [])[-20:]))

    def _log(self, scenario: str, kind: str, message: str) -> None:
        self._event_log.setdefault(scenario, []).append({
            "kind": kind,
            "message": message,
            "timestamp_utc": datetime.now(timezone.utc).strftime("%H:%M:%S UTC"),
        })

    def inject_transfer(
        self,
        scenario: str,
        from_account: str,
        to_account: str,
        amount_inr: float,
        device_id: str = "DEV-9921",
        beneficiary_id: str = "BEN-VPA-77",
        channel: str = "UPI",
        delay_seconds: int = 35,
    ) -> dict[str, Any]:
        graph = self.get_graph(scenario)
        accounts_map = {a["account_id"]: a for a in graph["accounts"]}

        # Auto-create accounts if the user typed a brand-new account ID
        for aid in (from_account, to_account):
            if aid not in accounts_map:
                new_acc = {
                    "account_id": aid,
                    "holder_label": f"Live Sandbox ({aid})",
                    "account_type": "savings",
                    "kyc_age_days": 10,
                    "avg_monthly_inr": 10000.0,
                    "device_id": device_id,
                    "beneficiary_ids": [beneficiary_id],
                    "is_mule_ground_truth": False,
                    "pattern_tag": "live_injected",
                    "upi_handle": f"{aid.lower().replace('-', '.')}@upi",
                }
                graph["accounts"].append(new_acc)
                accounts_map[aid] = new_acc

        transfers = graph["transfers"]
        max_offset = max((int(t.get("offset_seconds", 0)) for t in transfers), default=0)
        new_offset = max_offset + max(1, int(delay_seconds))
        base_time = datetime(2026, 12, 30, 14, 10, 0, tzinfo=timezone.utc)
        ts = (base_time + timedelta(seconds=new_offset)).strftime("%Y-%m-%dT%H:%M:%SZ")
        tx_id = f"LIVE-{len(transfers) + 1:04d}"

        new_tx = {
            "tx_id": tx_id,
            "from_account": from_account,
            "to_account": to_account,
            "amount_inr": round(float(amount_inr), 2),
            "timestamp_utc": ts,
            "offset_seconds": new_offset,
            "channel": channel,
            "device_id": device_id,
            "beneficiary_id": beneficiary_id,
            "hop_level": 1,
            "pattern_tag": "live_injected",
        }
        transfers.append(new_tx)

        # Update device & beneficiary registries
        dev_entry = next((d for d in graph["devices"] if d["device_id"] == device_id), None)
        if dev_entry is None:
            dev_entry = {
                "device_id": device_id,
                "device_model": "Live Injected Device",
                "linked_accounts": [],
            }
            graph["devices"].append(dev_entry)
        if from_account not in dev_entry["linked_accounts"]:
            dev_entry["linked_accounts"].append(from_account)

        ben_entry = next((b for b in graph["beneficiaries"] if b["beneficiary_id"] == beneficiary_id), None)
        if ben_entry is None:
            ben_entry = {"beneficiary_id": beneficiary_id, "linked_accounts": []}
            graph["beneficiaries"].append(ben_entry)
        for aid in (from_account, to_account):
            if aid not in ben_entry["linked_accounts"]:
                ben_entry["linked_accounts"].append(aid)

        self._log(
            scenario,
            "tx_injected",
            f"{tx_id}: {from_account} -> {to_account} ₹{amount_inr:,.0f} via {channel} ({device_id})",
        )
        return new_tx

    def run_playbook(self, scenario: str, playbook_id: str) -> dict[str, Any]:
        """Run a one-click live attack playbook against the active graph."""
        created: list[dict[str, Any]] = []
        if playbook_id == "hijack_legit":
            created.append(self.inject_transfer(scenario, "ACC-LEGIT-001", "ACC-MULE-102", 185000.0, "DEV-9921", "BEN-VPA-77", "IMPS", 20))
            created.append(self.inject_transfer(scenario, "ACC-LEGIT-001", "ACC-MULE-103", 92000.0, "DEV-9921", "BEN-VPA-77", "UPI", 15))
            created.append(self.inject_transfer(scenario, "ACC-LEGIT-001", "ACC-MULE-104", 91000.0, "DEV-9921", "BEN-VPA-77", "UPI", 15))
            msg = "Hijacked ACC-LEGIT-001 using shared mule device DEV-9921 (₹3.68L split across ring)."
        elif playbook_id == "spray_fanout":
            hub = "ACC-LIVE-HUB"
            created.append(self.inject_transfer(scenario, "ACC-LEGIT-002", hub, 360000.0, "DEV-1002", "BEN-CASHOUT-88", "IMPS", 10))
            for i in range(4):
                created.append(self.inject_transfer(scenario, hub, f"ACC-LIVE-EX{i+1}", 87500.0, "DEV-9921", "BEN-CASHOUT-88", "UPI", 12))
            msg = "Sprayed ₹3.6L from ACC-LIVE-HUB across 4 rapid exit mules within 48s."
        elif playbook_id == "ring_hop":
            created.append(self.inject_transfer(scenario, "ACC-LIVE-R1", "ACC-LIVE-R2", 210000.0, "DEV-9921", "BEN-VPA-77", "IMPS", 18))
            created.append(self.inject_transfer(scenario, "ACC-LIVE-R2", "ACC-LIVE-R3", 205000.0, "DEV-9921", "BEN-VPA-77", "UPI", 18))
            created.append(self.inject_transfer(scenario, "ACC-LIVE-R3", "ACC-LIVE-R1", 200000.0, "DEV-9921", "BEN-VPA-77", "IMPS", 18))
            msg = "Injected circular 3-hop mule ring ACC-LIVE-R1 -> R2 -> R3 -> R1 on DEV-9921."
        else:
            raise ValueError(f"Unknown playbook: {playbook_id}")
        self._log(scenario, "playbook", msg)
        return {"playbook": playbook_id, "message": msg, "injected_count": len(created), "transfers": created}

    def load_csv_transfers(self, scenario: str, csv_text: str) -> dict[str, Any]:
        """Parse uploaded CSV (from_account,to_account,amount_inr[,device_id,beneficiary_id,channel,offset_seconds])."""
        reader = csv.DictReader(io.StringIO(csv_text.strip()))
        accounts_map: dict[str, dict[str, Any]] = {}
        transfers: list[dict[str, Any]] = []
        base_time = datetime(2026, 12, 30, 14, 10, 0, tzinfo=timezone.utc)

        for idx, row in enumerate(reader):
            src = (row.get("from_account") or row.get("source") or "").strip()
            dst = (row.get("to_account") or row.get("target") or "").strip()
            if not src or not dst:
                continue
            amt = float(row.get("amount_inr") or row.get("amount") or 0)
            dev = (row.get("device_id") or f"DEV-UPL-{idx % 4}").strip()
            ben = (row.get("beneficiary_id") or f"BEN-UPL-{idx % 3}").strip()
            chan = (row.get("channel") or "UPI").strip().upper()
            offset = int(float(row.get("offset_seconds") or (idx * 30)))
            is_mule_val = str(row.get("is_mule", "")).strip().lower() in ("1", "true", "yes")

            for aid in (src, dst):
                if aid not in accounts_map:
                    accounts_map[aid] = {
                        "account_id": aid,
                        "holder_label": f"Uploaded ({aid})",
                        "account_type": "mule_suspect" if is_mule_val else "savings",
                        "kyc_age_days": 15 if is_mule_val else 365,
                        "avg_monthly_inr": 15000.0 if is_mule_val else 55000.0,
                        "device_id": dev,
                        "beneficiary_ids": [ben],
                        "is_mule_ground_truth": is_mule_val,
                        "pattern_tag": "uploaded",
                        "upi_handle": f"{aid.lower()}@upi",
                    }
            transfers.append({
                "tx_id": row.get("tx_id") or f"UPL-{idx + 1:04d}",
                "from_account": src,
                "to_account": dst,
                "amount_inr": round(amt, 2),
                "timestamp_utc": (base_time + timedelta(seconds=offset)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "offset_seconds": offset,
                "channel": chan,
                "device_id": dev,
                "beneficiary_id": ben,
                "hop_level": idx % 3,
                "pattern_tag": "uploaded",
            })

        if not transfers:
            raise ValueError("No valid transfer rows found. Expected headers: from_account,to_account,amount_inr")

        dev_map: dict[str, dict[str, Any]] = {}
        ben_map: dict[str, dict[str, Any]] = {}
        for acc in accounts_map.values():
            dev_map.setdefault(acc["device_id"], {"device_id": acc["device_id"], "device_model": "Uploaded Device", "linked_accounts": []})["linked_accounts"].append(acc["account_id"])
            for bid in acc["beneficiary_ids"]:
                ben_map.setdefault(bid, {"beneficiary_id": bid, "linked_accounts": []})["linked_accounts"].append(acc["account_id"])

        graph = {
            "scenario": scenario,
            "scenario_meta": {
                "name": "Uploaded Custom Graph (CSV)",
                "description": f"Live user-uploaded dataset with {len(accounts_map)} accounts and {len(transfers)} transfers.",
            },
            "accounts": list(accounts_map.values()),
            "devices": list(dev_map.values()),
            "beneficiaries": list(ben_map.values()),
            "transfers": sorted(transfers, key=lambda t: t["offset_seconds"]),
            "disclaimer": "User-uploaded dataset. Alerts indicate potential risk for review and must not be presented as proof of wrongdoing.",
        }
        return self.set_graph(scenario, graph, reason="csv_upload")


mule_session = MuleLiveSession()
