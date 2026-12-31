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
  Zap,
  Sliders,
  Upload,
  Send,
  GitBranch,
  Lock,
  Activity,
  Sparkles,
} from "lucide-react";
import {
  BASE_URL,
  useMuleTraceData,
  type MuleAlertItem,
  type MuleGraphResponse,
  type MuleConfig,
  type MuleTraceResult,
} from "../services/api";

const SCENARIOS = [
  { id: "common_synthetic", label: "Common Synthetic" },
  { id: "mule_ring", label: "Mule Ring" },
  { id: "fan_out", label: "Fan-Out" },
  { id: "fan_in", label: "Fan-In" },
  { id: "rapid_onward", label: "Rapid Onward" },
];

const SAMPLE_CSV = `from_account,to_account,amount_inr,device_id,beneficiary_id,channel,offset_seconds,is_mule
ACC-DEMO-A,ACC-DEMO-B,240000,DEV-RING-1,BEN-X1,IMPS,10,true
ACC-DEMO-B,ACC-DEMO-C,235000,DEV-RING-1,BEN-X1,UPI,40,true
ACC-DEMO-C,ACC-DEMO-A,230000,DEV-RING-1,BEN-X1,IMPS,75,true
ACC-DEMO-B,ACC-DEMO-D,95000,DEV-RING-1,BEN-X1,UPI,95,true
ACC-DEMO-B,ACC-DEMO-E,90000,DEV-RING-1,BEN-X1,UPI,115,true
ACC-CLEAN-1,ACC-CLEAN-2,1800,DEV-HOME-1,BEN-GROC,UPI,400,false`;

interface MuleGraphCanvasProps {
  data: MuleGraphResponse;
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  replayOffset: number;
  traceResult: MuleTraceResult | null;
}

function MuleGraphCanvasInner({
  data,
  selectedAccountId,
  onSelectAccount,
  replayOffset,
  traceResult,
}: MuleGraphCanvasProps) {
  const { fitView } = useReactFlow();

  const alertMap = useMemo(() => {
    const m = new Map<string, MuleAlertItem>();
    data.alerts.forEach((a) => m.set(a.account_id, a));
    return m;
  }, [data.alerts]);

  const clearedMap = useMemo(() => {
    const m = new Map<string, MuleAlertItem>();
    data.cleared_accounts.forEach((c) => m.set(c.account_id, c));
    return m;
  }, [data.cleared_accounts]);

  const selectedItem = useMemo(() => {
    return alertMap.get(selectedAccountId) || clearedMap.get(selectedAccountId) || null;
  }, [alertMap, clearedMap, selectedAccountId]);

  const trailNodeSet = useMemo(
    () => new Set(traceResult?.trail_accounts || []),
    [traceResult]
  );
  const trailTxSet = useMemo(
    () => new Set(traceResult?.trail_tx_ids || []),
    [traceResult]
  );

  const connectedSet = useMemo(() => {
    const s = new Set<string>([selectedAccountId]);
    if (selectedItem) {
      selectedItem.supporting_context.connected_accounts.forEach((c) => s.add(c));
      selectedItem.supporting_context.shared_device_accounts.forEach((c) => s.add(c));
    }
    return s;
  }, [selectedAccountId, selectedItem]);

  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.18, duration: 280 }), 80);
    return () => clearTimeout(t);
  }, [data.scenario, data.accounts.length, fitView]);

  const rfNodes: Node[] = useMemo(() => {
    const flaggedAccs = data.accounts.filter((a) => alertMap.has(a.account_id));
    const clearedAccs = data.accounts.filter((a) => !alertMap.has(a.account_id));

    const nodes: Node[] = [];
    const layoutGroup = (accs: typeof data.accounts, startY: number, isAlertGroup: boolean) => {
      accs.forEach((acc, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const alert = alertMap.get(acc.account_id);
        const cleared = clearedMap.get(acc.account_id);
        const item = alert || cleared;
        const isSelected = acc.account_id === selectedAccountId;
        const isInTrail = trailNodeSet.has(acc.account_id);
        const isConnected = connectedSet.has(acc.account_id) || isInTrail;
        const isEscalated = item?.analyst_verdict === "escalated";
        const isFP = item?.analyst_verdict === "false_positive";

        nodes.push({
          id: acc.account_id,
          position: { x: 50 + col * 235, y: startY + row * 122 },
          data: {
            label: (
              <div className="text-left font-sans">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`font-mono text-[10px] font-bold truncate ${
                      isAlertGroup ? "text-zinc-100" : "text-emerald-300"
                    }`}
                  >
                    {acc.account_id}
                  </span>
                  {isEscalated ? (
                    <span className="text-[8px] px-1.5 py-0.5 rounded font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50 flex items-center gap-0.5">
                      <Lock className="w-2 h-2" /> FROZEN
                    </span>
                  ) : isFP ? (
                    <span className="text-[8px] px-1.5 py-0.5 rounded font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">
                      FP SAFE
                    </span>
                  ) : alert ? (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                        alert.risk_level === "HIGH"
                          ? "bg-red-500/20 text-red-300 border border-red-500/40"
                          : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      }`}
                    >
                      {alert.risk_score}
                    </span>
                  ) : (
                    <span className="text-[8px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      OK {cleared?.risk_score ?? 0}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-400 truncate max-w-[170px]">
                  {acc.upi_handle}
                </div>
                <div className="text-[9px] text-zinc-500 font-mono mt-0.5 flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1">
                    <Smartphone className="w-2.5 h-2.5" /> {acc.device_id}
                  </span>
                  {acc.pattern_tag === "live_injected" && (
                    <span className="text-[8px] text-fuchsia-300 font-bold">LIVE</span>
                  )}
                </div>
              </div>
            ),
          },
          style: {
            background: isInTrail
              ? "#0e222e"
              : isSelected
              ? isAlertGroup
                ? "#281116"
                : "#0e251c"
              : isAlertGroup
              ? "#18141c"
              : "#111618",
            border: isInTrail
              ? "2px solid #22d3ee"
              : isEscalated
              ? "2px solid #f59e0b"
              : isSelected
              ? isAlertGroup
                ? "2px solid #ef4444"
                : "2px solid #10b981"
              : isAlertGroup
              ? "1px solid rgba(239,68,68,0.55)"
              : "1px solid rgba(16,185,129,0.35)",
            borderRadius: "10px",
            padding: "8px 10px",
            width: 196,
            color: "#e4e4e7",
            opacity:
              traceResult !== null
                ? isInTrail
                  ? 1
                  : 0.25
                : isConnected || !selectedAccountId
                ? 1
                : 0.42,
            transition: "all 180ms ease",
          },
        });
      });
    };

    layoutGroup(flaggedAccs, 45, true);
    const secondY = Math.max(1, Math.ceil(flaggedAccs.length / 4)) * 122 + 85;
    layoutGroup(clearedAccs, secondY, false);
    return nodes;
  }, [data.accounts, alertMap, clearedMap, selectedAccountId, connectedSet, traceResult, trailNodeSet]);

  const rfEdges: Edge[] = useMemo(() => {
    return data.transfers.map((tx) => {
      const isActiveInReplay = tx.offset_seconds <= replayOffset;
      const isLiveInjected = tx.pattern_tag === "live_injected";
      const isTrailEdge = trailTxSet.has(tx.tx_id);
      const isConnected =
        tx.from_account === selectedAccountId || tx.to_account === selectedAccountId;
      const isMuleTx = tx.pattern_tag !== "legitimate";

      const color = !isActiveInReplay
        ? "#27272a"
        : isTrailEdge
        ? "#22d3ee"
        : isLiveInjected
        ? "#e879f9"
        : isMuleTx
        ? isConnected
          ? "#ef4444"
          : "#f59e0b"
        : "#10b981";

      return {
        id: tx.tx_id,
        source: tx.from_account,
        target: tx.to_account,
        label: isActiveInReplay ? `₹${(tx.amount_inr / 1000).toFixed(1)}k` : undefined,
        animated: isActiveInReplay && (isTrailEdge || isLiveInjected || isMuleTx),
        markerEnd: { type: MarkerType.ArrowClosed, color },
        style: {
          stroke: color,
          strokeWidth: isTrailEdge || (isLiveInjected && isActiveInReplay) ? 2.8 : isConnected && isActiveInReplay ? 2.2 : 1.3,
          opacity: traceResult !== null ? (isTrailEdge ? 1 : 0.14) : isActiveInReplay ? 1 : 0.18,
        },
        labelStyle: {
          fill: isTrailEdge ? "#67e8f9" : isLiveInjected ? "#f0abfc" : "#d4d4d8",
          fontSize: 9,
          fontFamily: "monospace",
          fontWeight: isTrailEdge || isLiveInjected ? 700 : 400,
        },
        labelBgStyle: { fill: "#0d0e12", fillOpacity: 0.9 },
      };
    });
  }, [data.transfers, replayOffset, selectedAccountId, traceResult, trailTxSet]);

  return (
    <ReactFlow
      nodes={rfNodes}
      edges={rfEdges}
      onNodeClick={(_, node) => onSelectAccount(node.id)}
      fitView
      minZoom={0.3}
      maxZoom={1.7}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="#27272a" gap={20} size={1} />
      <Controls className="!bg-zinc-900 !border-zinc-800 !text-zinc-200" />
    </ReactFlow>
  );
}

export function MuleTraceWorkbench({ refreshKey = 0 }: { refreshKey?: number }) {
  const [scenario, setScenario] = useState<string>("common_synthetic");
  const { data, setData, loading, refetch } = useMuleTraceData(scenario);
  const [listTab, setListTab] = useState<"alerts" | "cleared">("alerts");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");

  // Interactive Executable Drawer Tab
  const [labTab, setLabTab] = useState<"none" | "inject" | "tuner" | "upload">("inject");
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<{ kind: "alert" | "ok" | "info"; text: string } | null>(null);

  // Live TX Injector Form
  const [txFrom, setTxFrom] = useState("ACC-LEGIT-001");
  const [txTo, setTxTo] = useState("ACC-MULE-102");
  const [txAmount, setTxAmount] = useState(195000);
  const [txDevice, setTxDevice] = useState("DEV-9921");
  const [txBen, setTxBen] = useState("BEN-VPA-77");
  const [txChannel, setTxChannel] = useState("IMPS");
  const [txDelay, setTxDelay] = useState(20);

  // Upload CSV / JSON Form
  const [uploadFormat, setUploadFormat] = useState<"csv" | "json">("csv");
  const [uploadText, setUploadText] = useState<string>(SAMPLE_CSV);

  // Downstream Trail Tracer
  const [traceResult, setTraceResult] = useState<MuleTraceResult | null>(null);

  // What-If Config State
  const [cfgDraft, setCfgDraft] = useState<MuleConfig | null>(null);

  // Time-Replay controls
  const [replayOffset, setReplayOffset] = useState<number>(2000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Case Summary Modal
  const [summaryModal, setSummaryModal] = useState<{ open: boolean; markdown: string }>({
    open: false,
    markdown: "",
  });
  const [copied, setCopied] = useState(false);

  const flashToast = (kind: "alert" | "ok" | "info", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    if (refreshKey > 0) refetch();
  }, [refreshKey]);

  const maxOffset = useMemo(() => {
    if (!data?.transfers?.length) return 1500;
    return Math.max(...data.transfers.map((t) => t.offset_seconds), 600);
  }, [data]);

  useEffect(() => {
    if (data?.active_config && !cfgDraft) {
      setCfgDraft(data.active_config);
    }
  }, [data?.active_config]);

  useEffect(() => {
    if (data) {
      const exists =
        data.alerts.some((a) => a.account_id === selectedAccountId) ||
        data.cleared_accounts.some((c) => c.account_id === selectedAccountId);
      if (!exists) {
        setSelectedAccountId(data.alerts[0]?.account_id || data.cleared_accounts[0]?.account_id || "");
      }
      setReplayOffset(maxOffset);
    }
  }, [data?.scenario, maxOffset]);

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
    }, 300);
    return () => clearInterval(timer);
  }, [isPlaying, maxOffset]);

  const selectedDetail: MuleAlertItem | null = useMemo(() => {
    if (!data) return null;
    return (
      data.alerts.find((a) => a.account_id === selectedAccountId) ||
      data.cleared_accounts.find((c) => c.account_id === selectedAccountId) ||
      data.alerts[0] ||
      data.cleared_accounts[0] ||
      null
    );
  }, [data, selectedAccountId]);

  // ── Live Executable Actions ──

  const handleInjectTx = async () => {
    setIsBusy(true);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/inject-tx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario,
          from_account: txFrom,
          to_account: txTo,
          amount_inr: Number(txAmount),
          device_id: txDevice,
          beneficiary_id: txBen,
          channel: txChannel,
          delay_seconds: Number(txDelay),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Injection failed");
      const json: MuleGraphResponse = await res.json();
      setData(json);
      setTraceResult(null);
      setSelectedAccountId(txFrom.trim().toUpperCase());
      if (json.newly_flagged_accounts && json.newly_flagged_accounts.length > 0) {
        flashToast(
          "alert",
          `NEW ALERT PROMOTED: ${json.newly_flagged_accounts.join(", ")} crossed risk threshold!`
        );
      } else {
        flashToast("ok", `Injected live ${txChannel} ₹${Number(txAmount).toLocaleString()} (${txFrom} → ${txTo})`);
      }
    } catch (err: any) {
      flashToast("alert", err?.message || "Failed to inject transfer");
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunPlaybook = async (playbookId: string) => {
    setIsBusy(true);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/playbook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, playbook_id: playbookId }),
      });
      if (!res.ok) throw new Error("Playbook failed");
      const json: any = await res.json();
      setData(json);
      setTraceResult(null);
      if (json.newly_flagged_accounts?.length) {
        setSelectedAccountId(json.newly_flagged_accounts[0]);
        flashToast(
          "alert",
          `${json.playbook_result?.message} — NEW ALERTS: ${json.newly_flagged_accounts.join(", ")}`
        );
      } else {
        flashToast("ok", json.playbook_result?.message || "Playbook executed");
      }
    } catch {
      flashToast("alert", "Failed to execute playbook");
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyConfig = async (next: Partial<MuleConfig>) => {
    const merged = { ...(cfgDraft || data?.active_config || {}), ...next } as MuleConfig;
    setCfgDraft(merged);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario,
          risk_threshold: merged.risk_threshold,
          pass_through_cutoff: merged.pass_through_cutoff,
          rapid_window_seconds: merged.rapid_window_seconds,
          shared_device_weight: merged.shared_device_weight,
          fan_min_txs: merged.fan_min_txs,
          fan_weight: merged.fan_weight,
        }),
      });
      if (res.ok) {
        const json: MuleGraphResponse = await res.json();
        setData(json);
      }
    } catch {
      // ignore transient error while sliding
    }
  };

  const handleVerdict = async (verdict: "escalated" | "false_positive" | "clear") => {
    if (!selectedDetail) return;
    setIsBusy(true);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/verdict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario,
          account_id: selectedDetail.account_id,
          verdict,
        }),
      });
      if (res.ok) {
        const json: MuleGraphResponse = await res.json();
        setData(json);
        flashToast(
          verdict === "escalated" ? "alert" : "ok",
          verdict === "escalated"
            ? `${selectedDetail.account_id} ESCALATED & TRAIL FROZEN`
            : verdict === "false_positive"
            ? `${selectedDetail.account_id} marked FALSE POSITIVE — metrics recalculated`
            : `Override cleared for ${selectedDetail.account_id}`
        );
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleTraceTrail = async () => {
    if (!selectedDetail) return;
    if (traceResult?.start_account === selectedDetail.account_id) {
      setTraceResult(null);
      return;
    }
    try {
      const res = await fetch(
        `${BASE_URL}/api/v1/mule/trace/${encodeURIComponent(selectedDetail.account_id)}?scenario=${encodeURIComponent(scenario)}`
      );
      if (res.ok) {
        const t: MuleTraceResult = await res.json();
        setTraceResult(t);
        flashToast(
          "info",
          `Traced ${t.hop_count} downstream hop(s) from ${t.start_account} totaling ₹${t.total_moved_inr.toLocaleString()}`
        );
      }
    } catch {
      flashToast("alert", "Trail trace failed");
    }
  };

  const handleUploadGraph = async () => {
    setIsBusy(true);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, format: uploadFormat, content: uploadText }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const json: MuleGraphResponse = await res.json();
      setData(json);
      setTraceResult(null);
      setSelectedAccountId(json.alerts[0]?.account_id || json.cleared_accounts[0]?.account_id || "");
      flashToast(
        "ok",
        `Uploaded custom ${uploadFormat.toUpperCase()} graph: ${json.accounts.length} accounts, ${json.alerts.length} alerts flagged.`
      );
    } catch (err: any) {
      flashToast("alert", err?.message || "Invalid CSV/JSON");
    } finally {
      setIsBusy(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isJson = file.name.toLowerCase().endsWith(".json");
    setUploadFormat(isJson ? "json" : "csv");
    const reader = new FileReader();
    reader.onload = () => setUploadText(String(reader.result || ""));
    reader.readAsText(file);
  };

  const handleResetScenario = async () => {
    setIsBusy(true);
    try {
      const res = await fetch(`${BASE_URL}/api/v1/mule/reset?scenario=${encodeURIComponent(scenario)}`, {
        method: "POST",
      });
      if (res.ok) {
        const json: MuleGraphResponse = await res.json();
        setData(json);
        setCfgDraft(json.active_config || null);
        setTraceResult(null);
        flashToast("info", `Reset '${scenario}' to clean synthetic baseline.`);
      }
    } finally {
      setIsBusy(false);
    }
  };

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
        Loading MuleTrace India live interactive engine...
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
  const activeCfg = cfgDraft || data.active_config;

  return (
    <div className="space-y-3">
      {/* Live Feedback Toast */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-mono flex items-center justify-between border animate-in fade-in duration-150 ${
            toast.kind === "alert"
              ? "bg-red-950/90 border-red-500/70 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.28)]"
              : toast.kind === "ok"
              ? "bg-emerald-950/90 border-emerald-500/60 text-emerald-200"
              : "bg-sky-950/90 border-sky-500/60 text-sky-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            {toast.text}
          </span>
          <button onClick={() => setToast(null)} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mandatory Non-Accusatory Review Disclaimer */}
      <div className="bg-amber-500/[0.06] border border-amber-500/25 rounded-xl px-4 py-2 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-amber-200/90">
          <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{data.review_notice}</span>
        </div>
        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
          LIVE EXECUTABLE ENGINE
        </span>
      </div>

      {/* Scenario Switcher + Precision / Recall / False-Alert Rate Bar */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setScenario(s.id);
                setTraceResult(null);
                setCfgDraft(null);
              }}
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

        <div className="flex flex-wrap items-center gap-3.5 text-xs font-mono">
          <div>
            <span className="text-zinc-400">Precision: </span>
            <span className="text-emerald-400 font-bold">{data.metrics.precision_pct}%</span>
          </div>
          <div>
            <span className="text-zinc-400">Recall: </span>
            <span className="text-sky-400 font-bold">{data.metrics.recall_pct}%</span>
          </div>
          <div>
            <span className="text-zinc-400">False-Alert: </span>
            <span className="text-amber-400 font-bold">{data.metrics.false_alert_rate_pct}%</span>
          </div>
          <span className="text-[10px] text-zinc-500">
            TP:{data.metrics.confusion_matrix.true_positives} FP:
            {data.metrics.confusion_matrix.false_positives} FN:
            {data.metrics.confusion_matrix.false_negatives} TN:
            {data.metrics.confusion_matrix.true_negatives}
          </span>
          <button
            onClick={handleResetScenario}
            disabled={isBusy}
            className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[10px] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>
      </div>

      {/* LIVE INTERACTIVE EXECUTION DECK (Injector / What-If Lab / Upload CSV) */}
      <div className="bg-[#11131b] border border-zinc-800/90 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800/80 bg-zinc-900/50">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setLabTab(labTab === "inject" ? "none" : "inject")}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                labTab === "inject"
                  ? "bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-500/40"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
            >
              <Zap className="w-3.5 h-3.5" /> Live TX Sandbox & Playbooks
            </button>
            <button
              onClick={() => setLabTab(labTab === "tuner" ? "none" : "tuner")}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                labTab === "tuner"
                  ? "bg-sky-500/20 text-sky-200 border border-sky-500/40"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> What-If Detection Lab
            </button>
            <button
              onClick={() => setLabTab(labTab === "upload" ? "none" : "upload")}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                labTab === "upload"
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
            >
              <Upload className="w-3.5 h-3.5" /> Upload Your Graph (CSV/JSON)
            </button>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">
            {data.accounts.length} accounts · {data.transfers.length} transfers
          </span>
        </div>

        {/* Drawer 1: Live TX Injector & One-Click Attack Playbooks */}
        {labTab === "inject" && (
          <div className="p-3 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 items-end text-[11px]">
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">From Account</label>
                <input
                  value={txFrom}
                  onChange={(e) => setTxFrom(e.target.value)}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">To Account</label>
                <input
                  value={txTo}
                  onChange={(e) => setTxTo(e.target.value)}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Amount (₹)</label>
                <input
                  type="number"
                  value={txAmount}
                  onChange={(e) => setTxAmount(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Device ID</label>
                <input
                  value={txDevice}
                  onChange={(e) => setTxDevice(e.target.value)}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Beneficiary</label>
                <input
                  value={txBen}
                  onChange={(e) => setTxBen(e.target.value)}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Channel</label>
                <select
                  value={txChannel}
                  onChange={(e) => setTxChannel(e.target.value)}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                >
                  <option value="UPI">UPI</option>
                  <option value="IMPS">IMPS</option>
                  <option value="NEFT">NEFT</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Delay (+sec)</label>
                <input
                  type="number"
                  min={1}
                  value={txDelay}
                  onChange={(e) => setTxDelay(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-zinc-200"
                />
              </div>
              <button
                onClick={handleInjectTx}
                disabled={isBusy}
                className="w-full py-1.5 px-3 rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50"
              >
                <Send className="w-3 h-3" /> Execute
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-zinc-800/70">
              <span className="text-[10px] font-mono text-zinc-500 uppercase">One-Click Playbooks:</span>
              <button
                onClick={() => handleRunPlaybook("hijack_legit")}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-md bg-red-950/60 hover:bg-red-900/70 border border-red-700/50 text-red-200 text-[11px] font-medium cursor-pointer transition"
              >
                🔥 Hijack Legit ACC-LEGIT-001 (DEV-9921)
              </button>
              <button
                onClick={() => handleRunPlaybook("spray_fanout")}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-md bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/50 text-amber-200 text-[11px] font-medium cursor-pointer transition"
              >
                ⚡ Spray Fan-Out (₹3.6L → 4 Exits)
              </button>
              <button
                onClick={() => handleRunPlaybook("ring_hop")}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-md bg-fuchsia-950/60 hover:bg-fuchsia-900/70 border border-fuchsia-700/50 text-fuchsia-200 text-[11px] font-medium cursor-pointer transition"
              >
                🔁 Inject 3-Hop Mule Ring
              </button>
            </div>
          </div>
        )}

        {/* Drawer 2: What-If Detection Lab (Live Tunable Thresholds) */}
        {labTab === "tuner" && activeCfg && (
          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-400">Alert Risk Threshold</span>
                <span className="font-mono text-sky-300 font-bold">{activeCfg.risk_threshold}</span>
              </div>
              <input
                type="range"
                min={15}
                max={90}
                value={activeCfg.risk_threshold}
                onChange={(e) => handleApplyConfig({ risk_threshold: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <span className="text-[10px] text-zinc-500">Lower catches more mules; higher cuts noise.</span>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-400">Pass-Through Cutoff</span>
                <span className="font-mono text-sky-300 font-bold">
                  {Math.round(activeCfg.pass_through_cutoff * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={Math.round(activeCfg.pass_through_cutoff * 100)}
                onChange={(e) => handleApplyConfig({ pass_through_cutoff: Number(e.target.value) / 100 })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <span className="text-[10px] text-zinc-500">Outflow ÷ Inflow ratio trigger.</span>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-400">Rapid Onward Window</span>
                <span className="font-mono text-sky-300 font-bold">{activeCfg.rapid_window_seconds}s</span>
              </div>
              <input
                type="range"
                min={30}
                max={600}
                step={15}
                value={activeCfg.rapid_window_seconds}
                onChange={(e) => handleApplyConfig({ rapid_window_seconds: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <span className="text-[10px] text-zinc-500">Max seconds from receipt to forward.</span>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-400">Shared Device Weight</span>
                <span className="font-mono text-sky-300 font-bold">{activeCfg.shared_device_weight} pts</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={activeCfg.shared_device_weight}
                onChange={(e) => handleApplyConfig({ shared_device_weight: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <span className="text-[10px] text-zinc-500">Penalty for shared device clusters.</span>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-400">Fan-In/Out Min TXs</span>
                <span className="font-mono text-sky-300 font-bold">{activeCfg.fan_min_txs}</span>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                value={activeCfg.fan_min_txs}
                onChange={(e) => handleApplyConfig({ fan_min_txs: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <span className="text-[10px] text-zinc-500">Minimum transfers for split/agg signal.</span>
            </div>
          </div>
        )}

        {/* Drawer 3: Upload Custom CSV / JSON Graph */}
        {labTab === "upload" && (
          <div className="p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  value={uploadFormat}
                  onChange={(e) => setUploadFormat(e.target.value as "csv" | "json")}
                  className="px-2 py-1 bg-zinc-950 border border-zinc-800 rounded text-zinc-200 font-mono text-[11px]"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </select>
                <label className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded text-zinc-300 cursor-pointer text-[11px]">
                  Choose File
                  <input type="file" accept=".csv,.json" onChange={handleFilePick} className="hidden" />
                </label>
                <button
                  onClick={() => {
                    setUploadFormat("csv");
                    setUploadText(SAMPLE_CSV);
                  }}
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded text-zinc-400 hover:text-zinc-200 cursor-pointer text-[11px]"
                >
                  Load Sample CSV
                </button>
              </div>
              <button
                onClick={handleUploadGraph}
                disabled={isBusy}
                className="px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer"
              >
                Run Detector on Uploaded Data
              </button>
            </div>
            <textarea
              rows={4}
              value={uploadText}
              onChange={(e) => setUploadText(e.target.value)}
              className="w-full p-2 bg-zinc-950 border border-zinc-800 rounded-md font-mono text-[10px] text-zinc-300"
              placeholder="from_account,to_account,amount_inr,device_id,beneficiary_id,channel,offset_seconds,is_mule"
            />
          </div>
        )}
      </div>

      {/* 3-Column Analyst Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
        {/* Left: Account-Behaviour Alerts & Cleared Legitimate Accounts */}
        <div className="lg:col-span-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3 flex flex-col max-h-[660px] space-y-2.5">
          <div className="flex items-center gap-1.5 bg-zinc-900/80 p-1 rounded-lg border border-zinc-800">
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
                  onClick={() => {
                    setSelectedAccountId(item.account_id);
                    setTraceResult(null);
                  }}
                  className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    isSelected
                      ? "bg-zinc-800/80 border-zinc-500"
                      : "bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-bold text-zinc-100 truncate">
                      {item.account_id}
                    </span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold shrink-0 ${
                        item.analyst_verdict === "escalated"
                          ? "bg-amber-500/25 text-amber-200"
                          : item.analyst_verdict === "false_positive"
                          ? "bg-sky-500/20 text-sky-300"
                          : item.risk_level === "CLEARED"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : item.risk_level === "HIGH"
                          ? "bg-red-500/20 text-red-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {item.analyst_verdict === "escalated"
                        ? "FROZEN"
                        : item.analyst_verdict === "false_positive"
                        ? "FP SAFE"
                        : item.risk_level === "CLEARED"
                        ? `OK ${item.risk_score}`
                        : `RISK ${item.risk_score}`}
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

          {/* Live Execution Event Log */}
          {data.event_log && data.event_log.length > 0 && (
            <div className="border-t border-zinc-800/80 pt-2">
              <div className="text-[10px] font-mono text-zinc-400 uppercase mb-1 flex items-center gap-1">
                <Activity className="w-3 h-3 text-fuchsia-400" /> Live Execution Log
              </div>
              <div className="max-h-24 overflow-y-auto space-y-1 text-[10px] font-mono text-zinc-400">
                {data.event_log.slice(0, 6).map((ev, i) => (
                  <div key={i} className="bg-zinc-950/70 border border-zinc-800/70 rounded px-2 py-1 leading-tight">
                    <span className="text-zinc-500">[{ev.timestamp_utc.split(" ")[0]}] </span>
                    <span className="text-zinc-300">{ev.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Center: Connected-Account Graph & Time-Replay Controls */}
        <div className="lg:col-span-6 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3 flex flex-col min-h-[540px]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2 border-b border-zinc-800/80">
            <div>
              <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-zinc-400" />
                Connected-Account & Fund Movement View
                {traceResult && (
                  <button
                    onClick={() => setTraceResult(null)}
                    className="ml-2 px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[10px] font-mono cursor-pointer"
                  >
                    Clear Trail ({traceResult.hop_count} hops) ×
                  </button>
                )}
              </h3>
              <p className="text-[11px] text-zinc-400">{data.scenario_meta.description}</p>
            </div>

            {/* Fund Movement Time-Replay */}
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
                onSelectAccount={(id) => {
                  setSelectedAccountId(id);
                  setTraceResult(null);
                }}
                replayOffset={replayOffset}
                traceResult={traceResult}
              />
            </ReactFlowProvider>
          </div>

          {/* Edge Legend */}
          <div className="flex flex-wrap items-center gap-4 pt-2 text-[10px] font-mono text-zinc-400">
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-red-500 inline-block" /> Selected Suspicious</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-amber-500 inline-block" /> Ring / Split Flow</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-emerald-500 inline-block" /> Legitimate</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-fuchsia-400 inline-block" /> Live Injected</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Traced Downstream</span>
          </div>
        </div>

        {/* Right: Explainable Investigation + Live Analyst Controls */}
        <div className="lg:col-span-3 bg-[#14161f] border border-zinc-800/80 rounded-xl p-3.5 flex flex-col justify-between max-h-[660px] overflow-y-auto space-y-3">
          {selectedDetail ? (
            <>
              <div className="space-y-3">
                <div className="flex items-start justify-between border-b border-zinc-800/80 pb-2.5">
                  <div>
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">
                      {selectedDetail.analyst_verdict === "escalated"
                        ? "Escalated / Frozen Trail"
                        : selectedDetail.risk_level === "CLEARED"
                        ? "Legitimate / Cleared"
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

                {/* Interactive Analyst Actions */}
                <div className="space-y-1.5">
                  <button
                    onClick={handleTraceTrail}
                    className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                      traceResult?.start_account === selectedDetail.account_id
                        ? "bg-cyan-500/20 text-cyan-200 border-cyan-500/50"
                        : "bg-zinc-900 hover:bg-zinc-800 text-cyan-300 border-cyan-800/60"
                    }`}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    {traceResult?.start_account === selectedDetail.account_id
                      ? `Clear Trail (${traceResult.hop_count} hops)`
                      : "Trace Downstream Money Trail"}
                  </button>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => handleVerdict("escalated")}
                      disabled={isBusy}
                      className="py-1.5 px-2 rounded-lg bg-amber-950/70 hover:bg-amber-900/70 border border-amber-600/50 text-amber-200 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" /> Freeze / Escalate
                    </button>
                    <button
                      onClick={() => handleVerdict("false_positive")}
                      disabled={isBusy}
                      className="py-1.5 px-2 rounded-lg bg-sky-950/70 hover:bg-sky-900/70 border border-sky-600/50 text-sky-200 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Mark Safe (FP)
                    </button>
                  </div>
                  {selectedDetail.analyst_verdict && (
                    <button
                      onClick={() => handleVerdict("clear")}
                      className="w-full py-1 text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer underline"
                    >
                      Clear analyst override
                    </button>
                  )}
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

              {/* Case Summary & Graph Export */}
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
