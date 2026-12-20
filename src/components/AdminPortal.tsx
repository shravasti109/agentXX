import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Code2,
  Copy,
  Database,
  Download,
  LogOut,
  Map as MapIcon,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AgentTraceRun,
  AuditLogEntry,
  CitizenProfile,
  Complaint,
  SessionUser,
  SystemIntegrationStatus,
} from '../types.ts';
import { CivicMap } from './CivicMap.tsx';
import { CountdownTimer } from './CountdownTimer.tsx';

type AdminTab =
  | 'queue'
  | 'hitl'
  | 'fraud'
  | 'scorecards'
  | 'risk'
  | 'traces'
  | 'backend';

interface AdminPortalProps {
  user: SessionUser;
  complaints: Complaint[];
  citizens: CitizenProfile[];
  auditLogs: AuditLogEntry[];
  traces: AgentTraceRun[];
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

export function AdminPortal({
  user,
  complaints,
  citizens,
  auditLogs,
  traces,
  onRefresh,
  onLogout,
}: AdminPortalProps) {
  const [tab, setTab] = useState<AdminTab>('queue');
  const [selectedId, setSelectedId] = useState<string | null>(complaints[0]?.id || null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotes, setActionNotes] = useState('');
  const [integration, setIntegration] = useState<SystemIntegrationStatus | null>(null);
  const [backendFiles, setBackendFiles] = useState<{
    appPy: string;
    schemaSql: string;
    requirementsTxt: string;
  } | null>(null);
  const [codeTab, setCodeTab] = useState<'appPy' | 'schemaSql' | 'requirementsTxt'>('appPy');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedId && complaints.length > 0) setSelectedId(complaints[0].id);
  }, [complaints, selectedId]);

  useEffect(() => {
    if (tab === 'backend' && !backendFiles) {
      fetch('/api/status')
        .then((r) => r.json())
        .then((d) => setIntegration(d as SystemIntegrationStatus))
        .catch(() => {});
      fetch('/api/python-backend')
        .then((r) => r.json())
        .then((d) => setBackendFiles(d))
        .catch(() => {});
    }
  }, [tab, backendFiles]);

  const selected = useMemo(
    () => complaints.find((c) => c.id === selectedId) || complaints[0] || null,
    [complaints, selectedId]
  );

  const filtered = useMemo(() => {
    if (filterStatus === 'all') return complaints;
    if (filterStatus === 'overdue') return complaints.filter((c) => c.deductionTriggered);
    if (filterStatus === 'fraud') return complaints.filter((c) => c.lavaDecision === 'FRAUD_FLAGGED' || c.citizenRedDot);
    return complaints.filter((c) => c.status === filterStatus);
  }, [complaints, filterStatus]);

  const hitlCases = useMemo(
    () =>
      complaints.filter(
        (c) =>
          c.status === 'flagged' ||
          c.status === 'in_review' ||
          c.lavaDecision === 'FRAUD_FLAGGED' ||
          c.lavaDecision === 'HUMAN_IN_LOOP' ||
          c.lavaDecision === 'MULTI_DEPT_ESCALATION'
      ),
    [complaints]
  );

  const totalDeduction = useMemo(
    () => complaints.reduce((acc, c) => acc + (c.deductionTriggered ? Math.max(150, c.salaryDeductionUsd) : 0), 0),
    [complaints]
  );
  const overdueCount = useMemo(
    () => complaints.filter((c) => c.deductionTriggered && c.status !== 'resolved').length,
    [complaints]
  );
  const fraudCitizenCount = useMemo(
    () => citizens.filter((c) => c.redDotFlagged).length,
    [citizens]
  );

  const scorecards = useMemo(() => {
    const map: Record<
      string,
      { department: string; open: number; resolved: number; overdue: number; deductionUsd: number }
    > = {};
    for (const c of complaints) {
      if (!map[c.department]) {
        map[c.department] = { department: c.department, open: 0, resolved: 0, overdue: 0, deductionUsd: 0 };
      }
      if (c.status === 'resolved') map[c.department].resolved += 1;
      else map[c.department].open += 1;
      if (c.deductionTriggered && c.status !== 'resolved') {
        map[c.department].overdue += 1;
        map[c.department].deductionUsd += Math.max(150, c.salaryDeductionUsd);
      }
    }
    return Object.values(map);
  }, [complaints]);

  const weatherRiskData = [
    { rainfall: '0mm', riskPct: 12 },
    { rainfall: '10mm', riskPct: 34 },
    { rainfall: '25mm', riskPct: 62 },
    { rainfall: '40mm', riskPct: 84 },
    { rainfall: '60mm+', riskPct: 95 },
  ];

  const handleReview = async (
    complaintId: string,
    action: 'approve_dispatch' | 'confirm_fraud' | 'mark_resolved' | 'simulate_overdue'
  ) => {
    setActionBusy(true);
    try {
      await fetch(`/api/complaints/${complaintId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          officerName: user.username,
          notes: actionNotes || `Admin action: ${action}`,
        }),
      });
      setActionNotes('');
      await onRefresh();
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyCode = () => {
    const text = backendFiles?.[codeTab] || '';
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCode = () => {
    const text = backendFiles?.[codeTab] || '';
    if (!text) return;
    const filename =
      codeTab === 'appPy' ? 'app.py' : codeTab === 'schemaSql' ? 'supabase_schema.sql' : 'requirements.txt';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const navItems: Array<{ key: AdminTab; label: string; icon: typeof ClipboardList }> = [
    { key: 'queue', label: 'Operations Queue', icon: ClipboardList },
    { key: 'hitl', label: 'Human-in-Loop', icon: UserCheck },
    { key: 'fraud', label: 'Fraud & Integrity', icon: ShieldAlert },
    { key: 'scorecards', label: 'Scorecards', icon: BarChart3 },
    { key: 'risk', label: 'Predictive Risk', icon: MapIcon },
    { key: 'traces', label: 'AI Traces (LangSmith)', icon: Activity },
    { key: 'backend', label: 'app.py & Supabase', icon: Database },
  ];

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-slate-900">
      {/* Dark Slate Sidebar — Distinct Admin Website Identity */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0F172A] text-slate-100 border-r border-slate-800">
        <div className="px-6 py-5 border-b border-slate-800">
          <div className="font-display text-lg font-bold tracking-tight text-white">
            CivicResolve
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Admin Command Portal
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{user.username}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.department}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Context Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-bold text-slate-900">CivicResolve Admin</span>
            <span className="hidden lg:inline text-xs text-slate-500 whitespace-nowrap">
              Admin Operations / <span className="font-semibold text-slate-900">{navItems.find((n) => n.key === tab)?.label}</span>
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                tab === item.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-6 space-y-6 max-w-[1400px] w-full">
          {/* Accountability KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Active Cases</div>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {complaints.filter((c) => c.status !== 'resolved' && c.status !== 'rejected_fraud').length}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">{hitlCases.length} awaiting HITL review</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Overdue 5-Day SLAs</div>
              <div className={`font-mono text-2xl font-bold tabular-nums mt-1 ${overdueCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {overdueCount}
              </div>
              <div className="text-[11px] text-red-600 mt-1">Salary deduction active</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Accrued Deductions</div>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                ${totalDeduction}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">$150 penalty per missed SLA</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Red-Dot Fraud Citizens</div>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {fraudCitizenCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Lowered trust weighting applied</div>
            </div>
          </div>

          {/* TAB 1: OPERATIONS QUEUE */}
          {tab === 'queue' && (
            <div className="grid xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    All Civic Cases
                  </h2>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    {(
                      [
                        ['all', 'All'],
                        ['overdue', 'Overdue'],
                        ['fraud', 'Fraud'],
                        ['in_review', 'Review'],
                        ['resolved', 'Resolved'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setFilterStatus(k)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          filterStatus === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="py-2.5 px-3">Case</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3">5-Day SLA Timer</th>
                        <th className="py-2.5 px-3 text-right">Emerg.</th>
                        <th className="py-2.5 px-3 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filtered.map((c) => {
                        const isSelected = selected?.id === c.id;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => setSelectedId(c.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5">
                                {c.citizenRedDot && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-red-600 shrink-0"
                                    title="Citizen fraud history"
                                  />
                                )}
                                <span className="font-mono text-[11px] text-slate-500">{c.id}</span>
                              </div>
                              <div className="font-medium text-slate-900 truncate max-w-[200px] mt-0.5">
                                {c.title}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {c.citizenName} · {c.lavaDecision.replace(/_/g, ' ')}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                              {c.department}
                            </td>
                            <td className="py-3 px-3">
                              <CountdownTimer
                                deadlineIso={c.slaDeadline}
                                status={c.status}
                                deductionUsd={c.salaryDeductionUsd}
                                compact
                              />
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                              {c.emergencyCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {c.weightedPriorityScore}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right Case Inspector */}
              <div className="xl:col-span-5 space-y-4">
                {selected ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{selected.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{selected.channel}</span>
                          {selected.citizenRedDot && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-red-700 inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-red-600" />
                                Red Dot Fraud
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                          {selected.title}
                        </h3>
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {selected.urgency}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{selected.description}</p>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <CountdownTimer
                        deadlineIso={selected.slaDeadline}
                        status={selected.status}
                        deductionUsd={selected.salaryDeductionUsd}
                      />
                    </div>

                    {/* Side-by-side Redacted Evidence & Google Satellite Tile */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-slate-500">
                          Redacted Photo ({selected.facesBlurred}f / {selected.platesBlurred}p)
                        </div>
                        {selected.redactedImageUrl ? (
                          <img
                            src={selected.redactedImageUrl}
                            alt={selected.title}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-[4/3] object-cover rounded-lg border border-slate-200"
                          />
                        ) : (
                          <div className="w-full aspect-[4/3] rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                            No photo
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-slate-500">
                          Google Satellite ({selected.satelliteVerification.verdict})
                        </div>
                        <img
                          src={selected.satelliteVerification.satelliteUrl}
                          alt="Satellite comparison tile"
                          referrerPolicy="no-referrer"
                          onError={(ev) => {
                            (ev.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                          className="w-full aspect-[4/3] object-cover rounded-lg border border-slate-200 bg-slate-100"
                        />
                      </div>
                    </div>

                    {/* AI Explainability */}
                    <div className="space-y-1.5 text-xs border-t border-slate-100 pt-3">
                      <div className="font-semibold text-slate-900">
                        AI Explainability ({selected.layaClassification.model})
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {selected.explainability.priorityReason}
                      </p>
                      {selected.explainability.departmentConflictAnalysis && (
                        <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-[11px] leading-relaxed">
                          <span className="font-semibold">Extended Thinking: </span>
                          {selected.explainability.departmentConflictAnalysis}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums pt-1">
                        Satellite conf {Math.round(selected.satelliteVerification.confidence * 100)}% ·
                        Embedding sim {selected.duplicateMatch.maxSimilarity.toFixed(2)} ·
                        Weather risk {Math.round(selected.weather.riskScore * 100)}%
                      </div>
                    </div>

                    {/* Officer HITL Controls */}
                    <div className="space-y-2.5 border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={actionNotes}
                        onChange={(e) => setActionNotes(e.target.value)}
                        placeholder="Optional officer audit note..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleReview(selected.id, 'approve_dispatch')}
                          className="px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                        >
                          Approve &amp; Dispatch
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleReview(selected.id, 'mark_resolved')}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Resolved
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleReview(selected.id, 'confirm_fraud')}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Confirm Fraud (Red Dot)
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleReview(selected.id, 'simulate_overdue')}
                          className="px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                        >
                          Test 5-Day Breach
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                    Select any complaint row to inspect evidence, satellite match, and SLA countdown.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: HUMAN-IN-LOOP */}
          {tab === 'hitl' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Human-in-the-Loop Authorization Queue ({hitlCases.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Lava routes ambiguous, multi-department, low-trust, or fraud-flagged cases for mandatory officer sign-off.
                </p>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {hitlCases.map((c) => (
                  <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-500">{c.id} · {c.lavaDecision.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        Trust {Math.round(c.citizenTrustScore * 100)}%
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900">{c.title}</h3>
                    <p className="text-xs text-slate-600">{c.explainability.priorityReason}</p>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void handleReview(c.id, 'approve_dispatch')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReview(c.id, 'confirm_fraud')}
                        className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
                      >
                        Flag Fraud
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(c.id);
                          setTab('queue');
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: FRAUD & CITIZEN TRUST REGISTRY */}
          {tab === 'fraud' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Citizen Trust &amp; Fraud Registry
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Citizens who submit fake or mismatched evidence receive a permanent red fraud dot and lower priority weight.
                  </p>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Citizen</th>
                      <th className="py-2.5 px-4">Integrity Status</th>
                      <th className="py-2.5 px-4 text-right">Trust Score</th>
                      <th className="py-2.5 px-4 text-right">Verified</th>
                      <th className="py-2.5 px-4 text-right">Fraud Flags</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {citizens.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 px-4 font-medium text-slate-900">{c.username}</td>
                        <td className="py-3 px-4">
                          {c.redDotFlagged ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                              <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                              Fraud Person (Weighted Down)
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">Trusted Citizen</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {Math.round(c.trustScore * 100)}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{c.verifiedReports}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">{c.fraudCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900">Immutable Audit Trail</h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {auditLogs.slice(0, 12).map((log) => (
                    <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-slate-500 mr-2">{log.complaintId}</span>
                        <span className="font-semibold text-slate-900">{log.action}</span>
                        <span className="text-slate-500"> · {log.actorName}</span>
                        {log.notes && <span className="text-slate-600"> — {log.notes}</span>}
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DEPARTMENT SCORECARDS */}
          {tab === 'scorecards' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Department Accountability Scorecard
                </h2>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={scorecards}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="open" name="Open" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="overdue" name="Overdue (>5d)" fill="#DC2626" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="resolved" name="Resolved" fill="#16A34A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Department</th>
                      <th className="py-2.5 px-4 text-right">Open</th>
                      <th className="py-2.5 px-4 text-right">Overdue</th>
                      <th className="py-2.5 px-4 text-right">Resolved</th>
                      <th className="py-2.5 px-4 text-right">Salary Deductions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scorecards.map((s) => (
                      <tr key={s.department}>
                        <td className="py-3 px-4 font-medium text-slate-900">{s.department}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{s.open}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">{s.overdue}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{s.resolved}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          ${s.deductionUsd}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: PREDICTIVE RISK & H3 MAP */}
          {tab === 'risk' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Global Incident &amp; Satellite Verification Map
                </h2>
                <CivicMap
                  center={{ lat: 18.5204, lng: 73.8567 }}
                  zoom={4}
                  complaints={complaints}
                  heightClass="h-[420px]"
                  initialMapType="hybrid"
                  onSelectComplaint={(c) => {
                    setSelectedId(c.id);
                    setTab('queue');
                  }}
                />
              </div>
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Rainfall vs. Pothole / Flood Risk (XGBoost Curve)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Trained in <span className="font-mono">backend/app.py</span> using weather API &amp; historical complaint density.
                  </p>
                </div>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weatherRiskData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="rainfall" tick={{ fontSize: 11 }} />
                      <YAxis unit="%" tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="riskPct" name="Predicted Risk %" fill="#0F172A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                  <div className="font-semibold text-slate-800">High-Risk H3 Spatial Cells</div>
                  {complaints.slice(0, 4).map((c) => (
                    <div key={c.id} className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                      <span className="text-slate-600">{c.h3Cell}</span>
                      <span className="text-slate-800 truncate mx-2">{c.address.split(',')[0]}</span>
                      <span className={c.weather.riskScore >= 0.7 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                        {Math.round(c.weather.riskScore * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: LANGSMITH TRACES */}
          {tab === 'traces' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  LangSmith Agent Workflow Traces
                </h2>
                <p className="text-xs text-slate-500">
                  Detects node errors, duplicate alerts, satellite mismatches, latency, and Laya token cost across every run.
                </p>
              </div>
              <div className="space-y-4">
                {traces.map((tr) => (
                  <div key={tr.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">{tr.workflowName}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-500">{tr.complaintId}</span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`font-semibold ${
                            tr.status === 'error' || tr.status === 'flagged' ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {tr.status}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                        {tr.totalLatencyMs}ms · ${tr.estimatedCostUsd.toFixed(5)}
                      </span>
                    </div>
                    {tr.errorMessage && (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {tr.errorMessage}
                      </div>
                    )}
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {tr.spans.map((sp, i) => (
                        <div key={`${tr.id}-${i}`} className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                sp.status === 'error'
                                  ? 'text-red-700'
                                  : sp.status === 'warning'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {sp.status.toUpperCase()}
                            </span>
                            <span className="font-mono text-slate-800">{sp.node}</span>
                            <span className="text-slate-500 truncate">{sp.detail}</span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {sp.latencyMs}ms
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 7: PYTHON APP.PY & SUPABASE SCHEMA */}
          {tab === 'backend' && (
            <div className="space-y-5">
              <div className="grid md:grid-cols-3 gap-4 text-xs">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-slate-500">Python AI Agent Backend</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 mt-1">/backend/app.py</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    FastAPI · LangGraph · LangSmith · FAISS · OpenCV · XGBoost
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-slate-500">Supabase Persistence</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {integration?.supabaseConfigured ? 'Connected via SUPABASE_URL' : 'Ready (set SUPABASE_URL env)'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Local persistent DB active right now
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-slate-500">Stored Image Vectors</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-1">
                    {integration?.embeddingVectorsStored ?? 0} vectors
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    gemini-embedding-2 cosine dedupe + FAISS in app.py
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    {(
                      [
                        ['appPy', 'backend/app.py'],
                        ['schemaSql', 'supabase_schema.sql'],
                        ['requirementsTxt', 'requirements.txt'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCodeTab(k)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                          codeTab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCode}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
                <pre className="p-4 bg-[#0F172A] text-slate-100 text-[11px] font-mono overflow-x-auto max-h-[480px] civic-scroll leading-relaxed">
                  {backendFiles?.[codeTab] || 'Loading source file...'}
                </pre>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
