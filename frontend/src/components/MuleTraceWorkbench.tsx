import { useState, useMemo, useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type Edge,
} from "@xyflow/react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Users,
  X,
  Copy,
  Check,
  Info,
} from "lucide-react";
import {
  BASE_URL,
  useMuleTraceData,
  type MuleAlertItem,
  type MuleGraphResponse,
} from "../services/api";

const SCENARIOS = [
  { id: "common_synthetic", label: "Common Synthetic Graph" },
  { id: "mule_ring", label: "Mule Ring" },
  { id: "fan_out", label: "Fan-Out (Splitting)" },
  { id: "fan_in", label: "Fan-In (Aggregation)" },
  { id: "rapid_onward", label: "Rapid Onward Transfer" },
];

interface MuleGraphCanvasProps {
  data: MuleGraphResponse;
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  replayOffset: number;
}

function MuleGraphCanvasInner({
  data,
  selectedAccountId,
  onSelectAccount,
  replayOffset,
}: MuleGraphCanvasProps) {
  const { fitView } = useReactFlow();

  const alertMap = useMemo(() => {
    const m = new Map<string, MuleAlertItem>();
    data.alerts.forEach((a) => m.set(a.account_id, a));
    return m;
  }, [data.alerts]);

  const selectedItem = useMemo(() => {
    return (
      data.alerts.find((a) => a.account_id === selectedAccountId) ||
      data.cleared_accounts.find((c) => c.account_id === selectedAccountId) ||
      null
    );
  }, [data, selectedAccountId]);

  const connectedSet = useMemo(() => {
    const s = new Set<string>([selectedAccountId]);
    if (selectedItem) {
      selectedItem.supporting_context.connected_accounts.forEach((c) => s.add(c));
      selectedItem.supporting_context.shared_device_accounts.forEach((c) => s.add(c));
    }
    return s;
  }, [selectedAccountId, selectedItem]);

  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.18, duration: 300 }), 80);
    return () => clearTimeout(t);
  }, [data.scenario, data.accounts.length, fitView]);

  const rfNodes: Node[] = useMemo(() => {
    const muleAccs = data.accounts.filter((a) => a.is_mule_ground_truth);
    const legitAccs = data.accounts.filter((a) => !a.is_mule_ground_truth);

    const nodes: Node[] = [];
    muleAccs.forEach((acc, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const alert = alertMap.get(acc.account_id);
      const isSelected = acc.account_id === selectedAccountId;
      const isConnected = connectedSet.has(acc.account_id);

      nodes.push({
        id: acc.account_id,
        position: { x: 60 + col * 240, y: 60 + row * 125 },
        data: {
          label: (
            <div className="text-left font-sans">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold text-zinc-100">
                  {acc.account_id}
                </span>
                {alert && (
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                      alert.risk_level === "HIGH"
                        ? "bg-red-500/20 text-red-300 border border-red-500/40"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    }`}
                  >
                    {alert.risk_score}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-zinc-400 truncate max-w-[165px]">
                {acc.upi_handle}
              </div>
              <div className="text-[9px] text-zinc-500 font-mono mt-0.5 flex items-center gap-1">
                <Smartphone className="w-2.5 h-2.5" /> {acc.device_id}
              </div>
            </div>
          ),
        },
        style: {
          background: isSelected ? "#261216" : isConnected ? "#1c1824" : "#14161f",
          border: isSelected
            ? "2px solid #ef4444"
            : alert
            ? "1px solid rgba(239,68,68,0.55)"
            : "1px solid #3f3f46",
          borderRadius: "10px",
          padding: "8px 10px",
          width: 190,
          color: "#e4e4e7",
          opacity: isConnected || !selectedAccountId ? 1 : 0.45,
        },
      });
    });

    const startY = Math.ceil(muleAccs.length / 4) * 125 + 90;
    legitAccs.forEach((acc, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const isSelected = acc.account_id === selectedAccountId;
      nodes.push({
        id: acc.account_id,
        position: { x: 60 + col * 240, y: startY + row * 115 },
        data: {
          label: (
            <div className="text-left font-sans">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold text-emerald-300">
                  {acc.account_id}
                </span>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  CLEARED
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 truncate max-w-[165px]">
                {acc.upi_handle}
              </div>
              <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                {acc.account_type} · {acc.device_id}
              </div>
            </div>
          ),
        },
        style: {
          background: isSelected ? "#0f241c" : "#111618",
          border: isSelected ? "2px solid #10b981" : "1px solid rgba(16,185,129,0.35)",
          borderRadius: "10px",
          padding: "8px 10px",
          width: 190,
          color: "#e4e4e7",
        },
      });
    });

    return nodes;
  }, [data.accounts, alertMap, selectedAccountId, connectedSet]);

  const rfEdges: Edge[] = useMemo(() => {
    return data.transfers.map((tx) => {
      const isActiveInReplay = tx.offset_seconds <= replayOffset;
      const isConnected =
        tx.from_account === selectedAccountId || tx.to_account === selectedAccountId;
      const isMuleTx = tx.pattern_tag !== "legitimate";
      return {
        id: tx.tx_id,
        source: tx.from_account,
        target: tx.to_account,
        label: isActiveInReplay ? `₹${(tx.amount_inr / 1000).toFixed(1)}k` : undefined,
        animated: isActiveInReplay && isMuleTx,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: !isActiveInReplay
            ? "#27272a"
            : isMuleTx
            ? isConnected
              ? "#ef4444"
              : "#f59e0b"
            : "#10b981",
        },
        style: {
          stroke: !isActiveInReplay
            ? "#27272a"
            : isMuleTx
            ? isConnected
              ? "#ef4444"
              : "#f59e0b"
            : "#10b981",
          strokeWidth: isConnected && isActiveInReplay ? 2.4 : 1.3,
          opacity: isActiveInReplay ? 1 : 0.2,
        },
        labelStyle: { fill: "#d4d4d8", fontSize: 9, fontFamily: "monospace" },
        labelBgStyle: { fill: "#0d0e12", fillOpacity: 0.85 },
      };
    });
  }, [data.transfers, replayOffset, selectedAccountId]);

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      onNodeClick={(_, node) => onSelectAccount(node.id)}
      fitView
      minZoom={0.35}
      maxZoom={1.6}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="#27272a" gap={20} size={1} />
      <Controls className="!bg-zinc-900 !border-zinc-800 !text-zinc-200" />
    </ReactFlow>
  );
}

export function MuleTraceWorkbench({ refreshKey = 0 }: { refreshKey?: number }) {
  const [scenario, setScenario] = useState<string>("common_synthetic");
  const { data, loading, refetch } = useMuleTraceData(scenario);
  const [listTab, setListTab] = useState<"alerts" | "cleared">("alerts");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");

  // Time-Replay controls (Bonus 1)
  const [replayOffset, setReplayOffset] = useState<number>(2000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Case Summary Modal (Bonus 2)
  const [summaryModal, setSummaryModal] = useState<{ open: boolean; markdown: string }>({
    open: false,
    markdown: "",
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (refreshKey > 0) refetch();
  }, [refreshKey]);

  const maxOffset = useMemo(() => {
    if (!data?.transfers?.length) return 1500;
    return Math.max(...data.transfers.map((t) => t.offset_seconds), 600);
  }, [data]);

  useEffect(() => {
    if (data?.alerts?.length) {
      const exists =
        data.alerts.some((a) => a.account_id === selectedAccountId) ||
        data.cleared_accounts.some((c) => c.account_id === selectedAccountId);
      if (!exists) {
        setSelectedAccountId(data.alerts[0].account_id);
      }
      setReplayOffset(maxOffset);
    }
  }, [data, maxOffset]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setReplayOffset((prev) => {
        if (prev >= maxOffset) {
          setIsPlaying(false);
          return maxOffset;
        }
        return prev + 25;
      });
    }, 350);
    return () => clearInterval(timer);
  }, [isPlaying, maxOffset]);

  const selectedDetail: MuleAlertItem | null = useMemo(() => {
    if (!data) return null;
    return (
      data.alerts.find((a) => a.account_id === selectedAccountId) ||
      data.cleared_accounts.find((c) => c.account_id === selectedAccountId) ||
      data.alerts[0] ||
      null
    );
  }, [data, selectedAccountId]);

  const handleOpenCaseSummary = async () => {
    if (!selectedDetail) return;
    try {
      const res = await fetch(
        `${BASE_URL}/api/v1/mule/case-summary/${encodeURIComponent(selectedDetail.account_id)}?scenario=${encodeURIComponent(scenario)}`
      );
      if (res.ok) {
        const json = await res.json();
        setSummaryModal({ open: true, markdown: json.markdown || "" });
      }
    } catch {
      // ignore
    }
  };

  const handleExportGraph = (format: "json" | "graphml") => {
    if (!selectedDetail) return;
    window.open(
      `${BASE_URL}/api/v1/mule/export/${encodeURIComponent(selectedDetail.account_id)}?scenario=${encodeURIComponent(scenario)}&format=${format}`,
      "_blank"
    );
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-center font-mono text-xs text-zinc-400">
        Loading MuleTrace India synthetic transaction graph...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center font-mono text-xs text-red-400">
        Unable to connect to MuleTrace backend at {BASE_URL}.
      </div>
    );
  }

  const activeItems = listTab === "alerts" ? data.alerts : data.cleared_accounts;

  return (
    <div className="space-y-4">
      {/* Mandatory Non-Accusatory Review Disclaimer */}
      <div className="bg-amber-500/[0.06] border border-amber-500/25 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-amber-200/90">
          <Info className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{data.review_notice}</span>
        </div>
        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
          SYNTHETIC BENCHMARK GRAPH
        </span>
      </div>

      {/* Scenario Switcher + Precision / Recall / False-Alert Rate Bar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              onClick={() => setScenario(s.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                scenario === s.id
                  ? "bg-zinc-100 text-zinc-950 font-semibold"
                  : "bg-zinc-900/70 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
          <div>
            <span className="text-zinc-400">Precision: </span>
            <span className="text-emerald-400 font-bold">{data.metrics.precision_pct}%</span>
          </div>
          <div>
            <span className="text-zinc-400">Recall: </span>
            <span className="text-sky-400 font-bold">{data.metrics.recall_pct}%</span>
          </div>
          <div>
            <span className="text-zinc-400">False-Alert Rate: </span>
            <span className="text-amber-400 font-bold">{data.metrics.false_alert_rate_pct}%</span>
          </div>
          <div className="text-[10px] text-zinc-500">
            TP:{data.metrics.confusion_matrix.true_positives} FP:
            {data.metrics.confusion_matrix.false_positives} FN:
            {data.metrics.confusion_matrix.false_negatives} TN:
            {data.metrics.confusion_matrix.true_negatives}
          </div>
        </div>
      </div>

      {/* 3-Column Analyst Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
        {/* Left: Account-Behaviour Alerts & Cleared Legitimate Accounts */}
        <div className="lg:col-span-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3 flex flex-col max-h-[650px]">
          <div className="flex items-center gap-1.5 mb-3 bg-zinc-900/80 p-1 rounded-lg border border-zinc-800">
            <button
              onClick={() => setListTab("alerts")}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                listTab === "alerts"
                  ? "bg-red-500/20 text-red-300 border border-red-500/30"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Alerts ({data.alerts.length})
            </button>
            <button
              onClick={() => setListTab("cleared")}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 ${
                listTab === "cleared"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Cleared ({data.cleared_accounts.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {activeItems.map((item) => {
              const isSelected = selectedDetail?.account_id === item.account_id;
              return (
                <button
                  key={item.account_id}
                  onClick={() => setSelectedAccountId(item.account_id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    isSelected
                      ? "bg-zinc-800/80 border-zinc-500"
                      : "bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-zinc-100">
                      {item.account_id}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                        item.risk_level === "CLEARED"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : item.risk_level === "HIGH"
                          ? "bg-red-500/20 text-red-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {item.risk_level === "CLEARED" ? "CLEARED" : `RISK ${item.risk_score}`}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300 mt-0.5 truncate">
                    {item.holder_label}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-500 truncate">
                    {item.upi_handle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Connected-Account Graph & Time-Replay Controls */}
        <div className="lg:col-span-6 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3 flex flex-col min-h-[540px]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2 border-b border-zinc-800/80">
            <div>
              <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-zinc-400" />
                Connected-Account & Fund Movement View
              </h3>
              <p className="text-[11px] text-zinc-400">{data.scenario_meta.description}</p>
            </div>

            {/* Bonus 1: Fund Movement Time-Replay */}
            <div className="flex items-center gap-2 bg-zinc-900/90 border border-zinc-800 px-2.5 py-1.5 rounded-lg">
              <button
                onClick={() => {
                  if (replayOffset >= maxOffset) setReplayOffset(0);
                  setIsPlaying(!isPlaying);
                }}
                className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                title="Replay fund movement over time"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <input
                type="range"
                min={0}
                max={maxOffset}
                value={replayOffset}
                onChange={(e) => {
                  setIsPlaying(false);
                  setReplayOffset(Number(e.target.value));
                }}
                className="w-24 accent-red-500 cursor-pointer"
              />
              <span className="font-mono text-[10px] text-zinc-300 w-12 text-right">
                +{replayOffset}s
              </span>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setReplayOffset(maxOffset);
                }}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                title="Show full trail"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex-1 rounded-lg overflow-hidden border border-zinc-800/70 bg-[#0d0e12]">
            <ReactFlowProvider>
              <MuleGraphCanvasInner
                data={data}
                selectedAccountId={selectedDetail?.account_id || ""}
                onSelectAccount={setSelectedAccountId}
                replayOffset={replayOffset}
              />
            </ReactFlowProvider>
          </div>
        </div>

        {/* Right: Explainable Investigation & Bonus Export/Summary */}
        <div className="lg:col-span-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3.5 flex flex-col justify-between max-h-[650px] overflow-y-auto space-y-3">
          {selectedDetail ? (
            <>
              <div className="space-y-3">
                <div className="flex items-start justify-between border-b border-zinc-800/80 pb-2.5">
                  <div>
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">
                      {selectedDetail.risk_level === "CLEARED"
                        ? "Legitimate Account (Not Flagged)"
                        : "Flagged Account Review"}
                    </span>
                    <h3 className="text-sm font-bold text-zinc-100 font-mono">
                      {selectedDetail.account_id}
                    </h3>
                    <p className="text-[11px] text-zinc-400">{selectedDetail.upi_handle}</p>
                  </div>
                  <div
                    className={`px-2.5 py-1 rounded-md font-mono text-xs font-bold ${
                      selectedDetail.risk_level === "CLEARED"
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : "bg-red-500/20 text-red-300 border border-red-500/40"
                    }`}
                  >
                    {selectedDetail.risk_score}/100
                  </div>
                </div>

                {/* Plain-Language Reasons */}
                <div>
                  <h4 className="text-[11px] font-semibold text-zinc-200 mb-1.5 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-zinc-400" />
                    Plain-Language Reasons
                  </h4>
                  <ul className="space-y-1.5">
                    {selectedDetail.plain_language_reasons.map((reason, idx) => (
                      <li
                        key={idx}
                        className="text-[11px] text-zinc-300 bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-2 leading-relaxed"
                      >
                        {reason}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Supporting Context */}
                <div>
                  <h4 className="text-[11px] font-semibold text-zinc-200 mb-1.5">
                    Supporting Context
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-zinc-900/50 border border-zinc-800/80 rounded-lg p-2.5">
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Inflow / Outflow</span>
                      <span className="font-mono text-zinc-200">
                        ₹{selectedDetail.supporting_context.inflow_inr.toLocaleString()} / ₹
                        {selectedDetail.supporting_context.outflow_inr.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Pass-Through</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(selectedDetail.supporting_context.pass_through_ratio * 100)}%
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Device ID</span>
                      <span className="font-mono text-zinc-200">
                        {selectedDetail.supporting_context.device_id}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px]">KYC Age</span>
                      <span className="font-mono text-zinc-200">
                        {selectedDetail.supporting_context.kyc_age_days} days
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-zinc-500 block text-[10px]">
                        Shared Device Accounts
                      </span>
                      <span className="font-mono text-zinc-300 text-[10px]">
                        {selectedDetail.supporting_context.shared_device_accounts.join(", ") ||
                          "None"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bonus 2 & 3 Actions */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                <button
                  onClick={handleOpenCaseSummary}
                  className="w-full py-2 px-3 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Generate Case Summary
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleExportGraph("json")}
                    className="py-1.5 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-mono flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> JSON
                  </button>
                  <button
                    onClick={() => handleExportGraph("graphml")}
                    className="py-1.5 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-mono flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> GraphML
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-zinc-500">Select an account to inspect.</div>
          )}
        </div>
      </div>

      {/* Case Summary Modal */}
      {summaryModal.open && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#14161f] border border-zinc-700 rounded-2xl max-w-2xl w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-zinc-400" />
                Investigator Case Summary
              </h3>
              <button
                onClick={() => setSummaryModal({ open: false, markdown: "" })}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="bg-[#0d0e12] border border-zinc-800 rounded-xl p-3.5 text-[11px] font-mono text-zinc-300 whitespace-pre-wrap max-h-[60vh] overflow-y-auto">
              {summaryModal.markdown}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(summaryModal.markdown);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="px-4 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy Report"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
