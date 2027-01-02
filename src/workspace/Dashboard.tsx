import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { money } from "../ledger/format";
import type { Page } from "./Sidebar";
import "./dashboard.css";

type TrendPoint = { period: string; label: string; revenue: string; expenses: string };
type DashboardData = {
  revenue: string;
  expenses: string;
  profit: string;
  previous_revenue: string;
  previous_expenses: string;
  receivables: string;
  payables: string;
  inventory_value: string;
  trend: TrendPoint[];
  expense_breakdown: { code: string; account: string; amount: string }[];
  recent: { id: number; date: string; memo: string; amount: string }[];
  low_stock: { id: number; name: string; quantity: number; reorder_level: number }[];
};

type MetricKey = "revenue" | "expenses" | "profit" | "receivables" | "payables" | "inventory_value";
type Preset = "owner" | "sales" | "bookkeeping" | "custom";
type DashboardPrefs = {
  preset: Preset;
  metrics: MetricKey[];
  trend: boolean;
  breakdown: boolean;
  recent: boolean;
  railOpen: boolean;
};

const metricLabels: Record<MetricKey, string> = {
  revenue: "Revenue",
  expenses: "Expenses",
  profit: "Net profit",
  receivables: "Receivables",
  payables: "Payables",
  inventory_value: "Inventory value",
};
const defaultPrefs: DashboardPrefs = {
  preset: "owner",
  metrics: ["revenue", "profit", "receivables", "inventory_value"],
  trend: true,
  breakdown: true,
  recent: true,
  railOpen: true,
};
const presets: Record<Exclude<Preset, "custom">, MetricKey[]> = {
  owner: ["revenue", "profit", "receivables", "inventory_value"],
  sales: ["revenue", "receivables", "expenses", "profit"],
  bookkeeping: ["expenses", "profit", "receivables", "payables"],
};

function readPrefs(path: string): DashboardPrefs {
  try {
    const raw = localStorage.getItem(`hisabiya-dashboard-v1:${path || "default"}`);
    if (!raw) return defaultPrefs;
    const value = JSON.parse(raw) as Partial<DashboardPrefs>;
    const allowed = new Set<MetricKey>(Object.keys(metricLabels) as MetricKey[]);
    const metrics = [...new Set(value.metrics?.filter(metric => allowed.has(metric)) ?? defaultPrefs.metrics)].slice(0, 4);
    return {
      ...defaultPrefs,
      ...value,
      metrics: metrics.length === 4 ? metrics : defaultPrefs.metrics,
      preset: value.preset && ["owner", "sales", "bookkeeping", "custom"].includes(value.preset) ? value.preset : "owner",
    };
  } catch {
    return defaultPrefs;
  }
}

function amount(raw: string) {
  const value = BigInt(raw || "0");
  return `${value < 0n ? "− " : ""}NPR ${money(raw || "0")}`;
}
function toNumber(raw: string) { return Number(raw || "0") / 100; }
function profitSeries(points: TrendPoint[]) {
  return points.map(point => String(BigInt(point.revenue) - BigInt(point.expenses)));
}
function priorValue(metric: MetricKey, data: DashboardData) {
  if (metric === "revenue") return data.previous_revenue;
  if (metric === "expenses") return data.previous_expenses;
  if (metric === "profit") return String(BigInt(data.previous_revenue) - BigInt(data.previous_expenses));
  return undefined;
}
function metricValue(metric: MetricKey, data: DashboardData) {
  return data[metric];
}
function trendValues(metric: MetricKey, data: DashboardData) {
  if (metric === "revenue") return data.trend.map(point => point.revenue);
  if (metric === "expenses") return data.trend.map(point => point.expenses);
  if (metric === "profit") return profitSeries(data.trend);
  return [];
}

function Sparkline({ values, negative = false }: { values: string[]; negative?: boolean }) {
  if (values.length < 2) return <span className="dashboard-spark-empty" aria-hidden="true" />;
  const numbers = values.map(toNumber);
  const min = Math.min(0, ...numbers);
  const max = Math.max(1, ...numbers);
  const points = numbers.map((value, index) => {
    const x = 2 + index * (96 / (numbers.length - 1));
    const y = 30 - ((value - min) / (max - min || 1)) * 26;
    return `${x},${y}`;
  }).join(" ");
  return <svg className={negative ? "dashboard-spark negative" : "dashboard-spark"} viewBox="0 0 100 32" aria-hidden="true"><polyline points={points} /></svg>;
}

function KpiCard({ metric, data }: { metric: MetricKey; data: DashboardData }) {
  const current = metricValue(metric, data);
  const previous = priorValue(metric, data);
  let change: string | undefined;
  let direction = "flat";
  if (previous !== undefined && BigInt(previous) !== 0n) {
    const delta = BigInt(current) - BigInt(previous);
    const sign = delta > 0n ? "+" : delta < 0n ? "−" : "";
    const percentage = Number((delta < 0n ? -delta : delta) * 1000n / (previous.startsWith("-") ? -BigInt(previous) : BigInt(previous))) / 10;
    change = `${sign}${percentage.toFixed(1)}% vs prev. month`;
    direction = delta > 0n ? "up" : delta < 0n ? "down" : "flat";
  }
  return (
    <article className="dashboard-kpi">
      <div className="dashboard-kpi-top"><span>{metricLabels[metric]}</span><span className="dashboard-period-hint">{previous ? "This month" : metric === "receivables" || metric === "payables" ? "Open balance" : "Current"}</span></div>
      <strong>{amount(current)}</strong>
      <div className="dashboard-kpi-footer">
        {change ? <span className={`dashboard-change ${direction}`}>{change}</span> : <span className="dashboard-change muted">Live balance</span>}
        <Sparkline values={trendValues(metric, data)} negative={metric === "expenses"} />
      </div>
    </article>
  );
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  const series = [points.map(point => toNumber(point.revenue)), points.map(point => toNumber(point.expenses))];
  const max = Math.max(1, ...series.flat());
  const left = 44, right = 714, top = 20, bottom = 184;
  const x = (index: number) => left + index * ((right - left) / Math.max(1, points.length - 1));
  const y = (value: number) => bottom - value / max * (bottom - top);
  const revenue = series[0].map((value, index) => `${x(index)},${y(value)}`).join(" ");
  const expenses = series[1].map((value, index) => `${x(index)},${y(value)}`).join(" ");
  const ticks = [0, 1, 2, 3].map(index => max * index / 3);
  return (
    <svg className="dashboard-trend-svg" viewBox="0 0 760 232" role="img" aria-label="Revenue and expenses over the last six months">
      {ticks.map((tick, index) => <g key={index}><line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="chart-gridline" /><text x={left - 8} y={y(tick) + 4} textAnchor="end" className="chart-axis">{tick === 0 ? "0" : `NPR ${Math.round(tick / 1000)}k`}</text></g>)}
      <polyline points={revenue} className="chart-revenue" />
      <polyline points={expenses} className="chart-expenses" />
      {points.map((point, index) => <g key={point.period}><circle cx={x(index)} cy={y(series[0][index])} r="3.5" className="chart-dot-revenue"><title>{point.label} revenue {amount(point.revenue)}</title></circle><circle cx={x(index)} cy={y(series[1][index])} r="3" className="chart-dot-expenses"><title>{point.label} expenses {amount(point.expenses)}</title></circle><text x={x(index)} y="216" textAnchor="middle" className="chart-axis">{point.label}</text></g>)}
    </svg>
  );
}

function CustomizeDialog({ prefs, setPrefs, close }: { prefs: DashboardPrefs; setPrefs: (next: DashboardPrefs) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);
  const applyPreset = (preset: Exclude<Preset, "custom">) => setPrefs({ ...prefs, preset, metrics: presets[preset] });
  const setMetric = (index: number, metric: MetricKey) => {
    const metrics = [...prefs.metrics];
    metrics[index] = metric;
    setPrefs({ ...prefs, preset: "custom", metrics });
  };
  return (
    <dialog className="dashboard-customize" ref={dialog} onClose={close}>
      <form method="dialog" className="dashboard-customize-form">
        <header><div><span className="dashboard-kicker">YOUR HOME VIEW</span><h2>Customize dashboard</h2></div><button className="dashboard-icon-button" aria-label="Close customization">×</button></header>
        <label className="customize-field">Layout preset<select value={prefs.preset} onChange={event => event.target.value !== "custom" && applyPreset(event.target.value as Exclude<Preset, "custom">)}><option value="owner">Owner overview</option><option value="sales">Sales & collections</option><option value="bookkeeping">Bookkeeping</option><option value="custom">Custom</option></select></label>
        <section className="customize-kpis"><h3>KPI cards</h3>{prefs.metrics.map((metric, index) => <label key={index}>Card {index + 1}<select value={metric} onChange={event => setMetric(index, event.target.value as MetricKey)}>{Object.entries(metricLabels).filter(([key]) => key === metric || !prefs.metrics.includes(key as MetricKey)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>)}</section>
        <fieldset className="customize-widgets"><legend>Dashboard sections</legend>{(["trend", "breakdown", "recent"] as const).map(widget => <label key={widget}><input type="checkbox" checked={prefs[widget]} onChange={event => setPrefs({ ...prefs, [widget]: event.target.checked, preset: "custom" })} />{widget === "trend" ? "Revenue & expense trend" : widget === "breakdown" ? "Expense breakdown" : "Recent transactions"}</label>)}</fieldset>
        <footer><button type="button" className="dashboard-secondary-button" onClick={() => setPrefs(defaultPrefs)}>Reset to default</button><button className="dashboard-primary-button" onClick={close}>Done</button></footer>
      </form>
    </dialog>
  );
}

export function Dashboard({ businessName, workspacePath, onOpenCommands, onAction, onNavigate }: {
  businessName: string;
  workspacePath: string;
  onOpenCommands: () => void;
  onAction: (title: string) => void;
  onNavigate: (page: Page) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [customize, setCustomize] = useState(false);
  const [prefs, setPrefs] = useState(() => readPrefs(workspacePath));
  const [mobileRail, setMobileRail] = useState(false);
  const currentMonth = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });

  useEffect(() => {
    try { localStorage.setItem(`hisabiya-dashboard-v1:${workspacePath || "default"}`, JSON.stringify(prefs)); } catch { /* storage may be unavailable */ }
  }, [prefs, workspacePath]);

  const refresh = useCallback(async () => {
    if (!isTauri()) {
      setError("Live dashboard data is available in the desktop app.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try { setData(await invoke<DashboardData>("dashboard_data")); }
    catch (cause) { setError(String(cause)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);

  const attentionCount = useMemo(() => {
    if (!data) return 0;
    return (BigInt(data.receivables) > 0n ? 1 : 0) + (BigInt(data.payables) > 0n ? 1 : 0) + data.low_stock.length;
  }, [data]);

  const railClass = prefs.railOpen ? "dashboard-shell rail-open" : "dashboard-shell rail-closed";
  return (
    <div className={railClass}>
      <section className="dashboard-main" role="region" aria-label="Dashboard overview">
        <header className="dashboard-header">
          <div><span className="dashboard-kicker">{businessName || "YOUR BUSINESS"}</span><h1>Overview</h1><p>Your books at a glance, based on posted activity.</p></div>
          <div className="dashboard-header-actions">
            <button className="dashboard-command-button" onClick={onOpenCommands}><span>⌕</span><span>Search actions</span><kbd>Ctrl/⌘ K</kbd></button>
            <button className="dashboard-secondary-button" onClick={() => setCustomize(true)}>Customize</button>
            <button className="dashboard-icon-button dashboard-rail-toggle" aria-label={prefs.railOpen ? "Collapse side panel" : "Show side panel"} aria-expanded={prefs.railOpen} onClick={() => { if (window.innerWidth <= 1200) setMobileRail(value => !value); else setPrefs({ ...prefs, railOpen: !prefs.railOpen }); }}>{prefs.railOpen ? "›" : "‹"}</button>
          </div>
        </header>

        <section className="dashboard-kpis" aria-label="Key business metrics">
          {prefs.metrics.map((metric, index) => data ? <KpiCard key={`${metric}-${index}`} metric={metric} data={data} /> : <article className="dashboard-kpi" key={`${metric}-${index}`} aria-busy={loading}><div className="dashboard-kpi-top"><span>{metricLabels[metric]}</span></div><div className="dashboard-skeleton" style={{ height: 24, width: "62%", margin: "12px 0 11px" }} /><div className="dashboard-skeleton" style={{ height: 8, width: "48%", marginTop: "auto" }} /></article>)}
        </section>

        <div className="dashboard-content-grid">
          {prefs.trend && <section className="dashboard-panel dashboard-trend-panel"><header className="dashboard-panel-header"><div><span className="dashboard-kicker">PERFORMANCE</span><h2>Income & expenses</h2><p>Monthly movement · last 6 months</p></div><span className="dashboard-live-dot">{currentMonth}</span></header>{loading ? <div className="dashboard-skeleton chart-skeleton" /> : data?.trend.length ? <><div className="dashboard-legend"><span><i className="legend-revenue" />Revenue</span><span><i className="legend-expenses" />Expenses</span></div><TrendChart points={data.trend} /></> : <div className="dashboard-empty">No journal activity to chart yet.</div>}</section>}
          {prefs.breakdown && <section className="dashboard-panel dashboard-breakdown-panel"><header className="dashboard-panel-header"><div><span className="dashboard-kicker">THIS MONTH</span><h2>Expenses by account</h2></div><button className="dashboard-text-button" onClick={() => onNavigate("Income Statement")}>View report <span>↗</span></button></header>{loading ? <div className="dashboard-skeleton bars-skeleton" /> : data?.expense_breakdown.length ? <div className="expense-breakdown">{data.expense_breakdown.map((slice, index) => { const max = Math.max(...data.expense_breakdown.map(item => Number(item.amount))); const pct = max ? Number(slice.amount) / max * 100 : 0; return <div className="expense-row" key={slice.code}><div className="expense-row-top"><span>{slice.account}</span><strong>{amount(slice.amount)}</strong></div><div className="expense-track"><span style={{ width: `${pct}%`, animationDelay: `${index * 70}ms` }} /></div></div>; })}</div> : <div className="dashboard-empty">No expenses posted this month.</div>}</section>}
          {prefs.recent && <section className="dashboard-panel dashboard-recent-panel"><header className="dashboard-panel-header"><div><span className="dashboard-kicker">LEDGER</span><h2>Recent transactions</h2></div><button className="dashboard-text-button" onClick={() => onNavigate("Transactions")}>Open journal <span>↗</span></button></header>{loading ? <div className="dashboard-skeleton rows-skeleton" /> : data?.recent.length ? <div className="recent-table-wrap"><table className="recent-table"><thead><tr><th>Date</th><th>Description</th><th className="amount-col">Debit total</th></tr></thead><tbody>{data.recent.map(entry => <tr key={entry.id}><td>{new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td><td><span className="recent-memo">{entry.memo}</span><small>JV-{String(entry.id).padStart(6, "0")}</small></td><td className="amount-col">{amount(entry.amount)}</td></tr>)}</tbody></table></div> : <div className="dashboard-empty">Your posted activity will appear here.</div>}</section>}
        </div>
        {error && <div className="dashboard-error" role="alert"><span>{error}</span><button onClick={() => void refresh()}>Retry</button></div>}
        <footer className="dashboard-footer"><span>Amounts in NPR · Accounting totals use posted journal entries.</span><button onClick={() => void refresh()} disabled={loading}>{loading ? "Refreshing…" : "Refresh data"}</button></footer>
      </section>

      <aside className={`dashboard-rail${mobileRail ? " mobile-open" : ""}`} aria-label="Dashboard tools">
        <header className="rail-header"><div><span className="dashboard-kicker">WORKSPACE</span><h2>At a glance</h2></div><button className="dashboard-icon-button rail-close" onClick={() => setMobileRail(false)} aria-label="Close side panel">×</button></header>
        <section className="rail-section"><div className="rail-section-title"><h3>Quick actions</h3></div><div className="rail-actions"><button onClick={() => onAction("Create sales invoice")}><span>＋</span>New sales invoice</button><button onClick={() => onAction("Record purchase from supplier")}><span>＋</span>Record purchase</button><button onClick={() => onAction("Receive customer payment")}><span>↙</span>Receive payment</button><button onClick={() => onAction("Pay supplier")}><span>↗</span>Pay supplier</button><button onClick={() => onAction("Add new product")}><span>＋</span>Add product</button></div></section>
        <section className="rail-section rail-attention"><div className="rail-section-title"><h3>Needs attention</h3>{attentionCount > 0 && <span className="attention-count">{attentionCount}</span>}</div>{loading ? <div className="dashboard-skeleton rail-skeleton" /> : data && attentionCount > 0 ? <ul>{BigInt(data.receivables) > 0n && <li><button onClick={() => onNavigate("Sales")}><span className="attention-mark" /><span><strong>Customer balances</strong><small>{amount(data.receivables)} open</small></span><b>›</b></button></li>}{BigInt(data.payables) > 0n && <li><button onClick={() => onNavigate("Purchases")}><span className="attention-mark amber" /><span><strong>Supplier balances</strong><small>{amount(data.payables)} open</small></span><b>›</b></button></li>}{data.low_stock.map(item => <li key={item.id}><button onClick={() => onNavigate("Inventory")}><span className="attention-mark red" /><span><strong>{item.name}</strong><small>{item.quantity} left · reorder at {item.reorder_level}</small></span><b>›</b></button></li>)}</ul> : <div className="rail-all-clear"><span>✓</span><strong>All caught up</strong><p>No open balances or low-stock alerts.</p></div>}</section>
        {data && <section className="rail-summary"><span>OPEN RECEIVABLES</span><strong>{amount(data.receivables)}</strong><span>OPEN PAYABLES</span><strong>{amount(data.payables)}</strong></section>}
        <div className="rail-file"><span className="rail-file-dot" /><span>Live workspace data</span></div>
      </aside>
      <button className="mobile-rail-fab" onClick={() => setMobileRail(true)} aria-label="Open quick actions and attention panel">Tools{attentionCount > 0 && <b>{attentionCount}</b>}</button>
      {customize && <CustomizeDialog prefs={prefs} setPrefs={setPrefs} close={() => setCustomize(false)} />}
    </div>
  );
}
