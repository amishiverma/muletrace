"""
backend/mule_engine/exporter.py
Auto-generated Investigator Case Summary & Suspicious Network Graph Exporter (JSON / GraphML).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from xml.sax.saxutils import escape


def generate_case_summary(
    account_id: str,
    graph_data: dict[str, Any],
    analysis: dict[str, Any],
) -> dict[str, Any]:
    """
    Build a structured, plain-language investigator case summary for a flagged or cleared account.
    """
    all_items = analysis.get("alerts", []) + analysis.get("cleared_accounts", [])
    target = next((x for x in all_items if x["account_id"] == account_id), None)
    if target is None:
        return {"error": f"Account {account_id} not found"}

    ctx = target["supporting_context"]
    connected = set(ctx.get("connected_accounts", [])) | {account_id}
    related_txs = [
        t for t in graph_data.get("transfers", [])
        if t["from_account"] in connected or t["to_account"] in connected
    ]

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    reasons_md = "\n".join(f"- {r}" for r in target["plain_language_reasons"])
    tx_lines = "\n".join(
        f"- `{t['tx_id']}` | {t['timestamp_utc']} | `{t['from_account']}` -> `{t['to_account']}` | ₹{t['amount_inr']:,.2f} ({t['channel']})"
        for t in related_txs[:15]
    )

    markdown_report = (
        f"# MuleTrace India — Investigator Case Summary\n"
        f"**Generated:** {generated_at}  \n"
        f"**Scenario:** {graph_data.get('scenario_meta', {}).get('name', graph_data.get('scenario'))}  \n"
        f"**Account:** `{account_id}` ({target['holder_label']} · `{target['upi_handle']}`)  \n"
        f"**Risk Score:** {target['risk_score']}/100 ({target['risk_level']})  \n\n"
        f"> **Review Notice:** Alerts indicate potential risk for analyst review and must not be presented as proof of wrongdoing by any account holder.\n\n"
        f"## 1. Plain-Language Signals\n{reasons_md}\n\n"
        f"## 2. Supporting Context\n"
        f"- **Inflow / Outflow:** ₹{ctx['inflow_inr']:,.2f} / ₹{ctx['outflow_inr']:,.2f}\n"
        f"- **Pass-Through Ratio:** {round(ctx['pass_through_ratio'] * 100)}%\n"
        f"- **Device ID:** `{ctx['device_id']}` (Shared with: {', '.join(ctx['shared_device_accounts']) or 'None'})\n"
        f"- **Connected Accounts:** {', '.join(ctx['connected_accounts']) or 'None'}\n\n"
        f"## 3. Related Fund Trail ({len(related_txs)} transfers)\n{tx_lines}\n"
    )

    return {
        "account_id": account_id,
        "generated_at": generated_at,
        "risk_score": target["risk_score"],
        "risk_level": target["risk_level"],
        "markdown": markdown_report,
        "related_transfers_count": len(related_txs),
    }


def export_subgraph(
    account_id: str,
    graph_data: dict[str, Any],
    analysis: dict[str, Any],
    fmt: str = "json",
) -> dict[str, Any] | str:
    """
    Export the suspicious connected component around `account_id` as JSON or GraphML.
    """
    all_items = analysis.get("alerts", []) + analysis.get("cleared_accounts", [])
    target = next((x for x in all_items if x["account_id"] == account_id), None)
    if target is None:
        return {"error": f"Account {account_id} not found"}

    ctx = target["supporting_context"]
    sub_ids = set(ctx.get("connected_accounts", [])) | set(ctx.get("shared_device_accounts", [])) | {account_id}

    sub_accounts = [a for a in graph_data.get("accounts", []) if a["account_id"] in sub_ids]
    sub_transfers = [
        t for t in graph_data.get("transfers", [])
        if t["from_account"] in sub_ids and t["to_account"] in sub_ids
    ]

    if fmt.lower() == "graphml":
        lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
            '  <key id="label" for="node" attr.name="label" attr.type="string"/>',
            '  <key id="device" for="node" attr.name="device_id" attr.type="string"/>',
            '  <key id="amount" for="edge" attr.name="amount_inr" attr.type="double"/>',
            '  <key id="ts" for="edge" attr.name="timestamp_utc" attr.type="string"/>',
            '  <graph id="MuleTraceSubgraph" edgedefault="directed">',
        ]
        for acc in sub_accounts:
            aid = escape(acc["account_id"])
            lbl = escape(acc["holder_label"])
            dev = escape(acc["device_id"])
            lines.append(f'    <node id="{aid}"><data key="label">{lbl}</data><data key="device">{dev}</data></node>')
        for tx in sub_transfers:
            tid = escape(tx["tx_id"])
            src = escape(tx["from_account"])
            dst = escape(tx["to_account"])
            lines.append(
                f'    <edge id="{tid}" source="{src}" target="{dst}">'
                f'<data key="amount">{tx["amount_inr"]}</data>'
                f'<data key="ts">{escape(tx["timestamp_utc"])}</data></edge>'
            )
        lines.append("  </graph>")
        lines.append("</graphml>")
        return "\n".join(lines)

    return {
        "export_format": "json",
        "root_account": account_id,
        "nodes": sub_accounts,
        "edges": sub_transfers,
    }
