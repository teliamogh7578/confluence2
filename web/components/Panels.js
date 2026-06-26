"use client";
import { useEffect, useRef, useState } from "react";
import {
  ComposedChart, AreaChart, Area, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from "recharts";
import { impactReasons, actionTier, ARCHETYPE } from "../lib/explain";
import {
  fmtInt, fmtPct, fmtK, coverageCurve, compositionBy, compositionWeighted,
  priorityRows, triageRows,
} from "../lib/analytics";

const C = {
  accent: "#e0913f", gold: "#f2c14e", brick: "#c4562f", maroon: "#8f1d1d",
  chronic: "#e0913f", emerging: "#cf5a36", stable: "#8d8472",
  line: "#322c24", line2: "#463e32", muted: "#a89e8d", text: "#f4efe6",
};
const TIP = { background: "rgba(20,18,15,.96)", border: `1px solid ${C.line2}`, borderRadius: 10, fontSize: 12, color: C.text };
const klassColor = (k) => (k === "chronic" ? C.chronic : k === "emerging" ? C.emerging : C.stable);
const ARCH_SHORT = { "office-morning": "Office AM", "school-midday": "School midday", "early-clearing": "Early clearing", mixed: "Mixed" };
const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/* ---- count-up ----------------------------------------------------------- */
function useCountUp(target, dur = 850) {
  const [v, setV] = useState(0);
  const raf = useRef();
  useEffect(() => {
    const to = Number(target) || 0;
    let start = null;
    const tick = (t) => {
      if (start == null) start = t;
      const p = Math.min(1, (t - start) / dur);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, dur]);
  return v;
}

/* ---- live metric rail --------------------------------------------------- */
function Card({ k, value, fmt, sub, tone, fill }) {
  const v = useCountUp(value ?? 0);
  const disp = value == null ? "-" : fmt === "pct" ? v.toFixed(1) + "%" : fmt === "k" ? fmtK(v) : Math.round(v).toLocaleString();
  return (
    <div className={`metric-card ${tone || ""} ${fill != null ? "wide" : ""}`}>
      <div className="mk">{k}</div>
      <div className="mv num">{disp}</div>
      {sub && <div className="ms">{sub}</div>}
      {fill != null && <div className="bar"><span style={{ width: `${Math.min(100, fill * 100).toFixed(1)}%` }} /></div>}
    </div>
  );
}

export function LiveMetrics({ stats }) {
  return (
    <div className="metrics">
      <Card k="Zones targeted" value={stats.nZones} sub={`of ${stats.totalCells.toLocaleString()} active`} tone="accent" />
      <Card k="Chronic / emerging" value={stats.chronic} sub={`${stats.emerging} emerging · ${stats.chronic} chronic`} />
      <Card k="Violations covered" value={stats.cov} fmt="k" sub={`${(stats.covPct * 100).toFixed(1)}% of the city`} fill={stats.covPct} />
      <Card k="Forecast next wk" value={stats.forecast} fmt="k" sub="model-predicted volume" />
      <Card k="Repeat-offender share" value={stats.repeat * 100} fmt="pct" sub="avg across targeted zones" />
      <Card k="Enforcement waste" value={stats.waste * 100} fmt="pct" sub="avg booking rejection" />
    </div>
  );
}

/* ---- coverage (Pareto) curve -------------------------------------------- */
export function CoverageChart({ cells, metric, limit }) {
  const data = coverageCurve(cells, metric);
  return (
    <div className="chart-card span2">
      <h3>Coverage - how few zones carry the problem</h3>
      <div className="sub">Cumulative share of violations as you target the top-N zones by {metric}. The marker is your current selection.</div>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 6, right: 12, left: -10, bottom: 2 }}>
          <defs>
            <linearGradient id="cov" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.accent} stopOpacity={0.34} />
              <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="n" stroke={C.muted} fontSize={10} tickLine={false} />
          <YAxis stroke={C.muted} fontSize={10} unit="%" tickLine={false} axisLine={false} />
          <Tooltip contentStyle={TIP} formatter={(v) => v.toFixed(1) + "%"} labelFormatter={(l) => `top ${l} zones`} />
          <ReferenceLine x={limit} stroke={C.accent} strokeDasharray="4 3"
            label={{ value: `you: ${limit}`, fill: C.accent, fontSize: 10, position: "top" }} />
          <Area type="monotone" dataKey="pct" stroke={C.accent} strokeWidth={2.4} fill="url(#cov)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---- backtest ----------------------------------------------------------- */
export function BacktestChart({ backtest, limit }) {
  if (!backtest) return null;
  const data = backtest.curve.map((d) => ({ n: d.n, Model: d.model * 100, Persistence: d.persistence * 100, Oracle: d.oracle * 100 }));
  const m = backtest.metrics || {};
  const markN = data.reduce((best, d) => (Math.abs(d.n - limit) < Math.abs(best - limit) ? d.n : best), data[0]?.n || 0);
  return (
    <div className="chart-card span2">
      <h3>Forecast backtest - predicting {backtest.test_period}</h3>
      <div className="sub">Held-out test: our model vs. chasing last month (persistence) vs. the perfect-foresight oracle.</div>
      <ResponsiveContainer width="100%" height={230}>
        <ComposedChart data={data} margin={{ top: 6, right: 12, left: -10, bottom: 2 }}>
          <defs>
            <linearGradient id="mdl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.accent} stopOpacity={0.3} />
              <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="n" stroke={C.muted} fontSize={10} tickLine={false} />
          <YAxis stroke={C.muted} fontSize={10} unit="%" tickLine={false} axisLine={false} />
          <Tooltip contentStyle={TIP} formatter={(v) => v.toFixed(1) + "%"} labelFormatter={(l) => `top ${l} zones`} />
          <ReferenceLine x={markN} stroke={C.muted} strokeDasharray="4 3" />
          <ReferenceLine x={154} stroke={C.line2} strokeDasharray="2 4" label={{ value: "patrol-154", fill: C.muted, fontSize: 9, position: "insideTopLeft" }} />
          <Line type="monotone" dataKey="Oracle" stroke={C.stable} dot={false} strokeWidth={1.4} strokeDasharray="5 4" />
          <Area type="monotone" dataKey="Model" stroke={C.accent} strokeWidth={2.6} fill="url(#mdl)" />
          <Line type="monotone" dataKey="Persistence" stroke={C.brick} dot={false} strokeWidth={1.6} />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="chart-note">
        At top-300 the model captures <b>{fmtPct(m["model@300"])}</b> of next-month violations - beating last-month
        patrol ({fmtPct(m["persistence@300"])}) and approaching the oracle ceiling ({fmtPct(m["oracle@300"])}).
      </div>
    </div>
  );
}

/* ---- composition charts ------------------------------------------------- */
export function ClassDonut({ shown }) {
  const data = compositionBy(shown, "klass");
  return (
    <div className="chart-card">
      <h3>Triage mix of your selection</h3>
      <div className="sub">Chronic → structural · emerging → enforce</div>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={2} stroke="none">
            {data.map((d) => <Cell key={d.name} fill={klassColor(d.name)} />)}
          </Pie>
          <Tooltip contentStyle={TIP} formatter={(v, n) => [v + " zones", cap(n)]} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ArchetypeBar({ shown }) {
  const data = compositionBy(shown, "archetype").map((d) => ({ name: ARCH_SHORT[d.name] || d.name, value: d.value }));
  return (
    <div className="chart-card">
      <h3>Land-use pattern (time-of-day archetype)</h3>
      <div className="sub">Derived from each zone's own violation timing</div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 14, left: 14, bottom: 2 }}>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" stroke={C.muted} fontSize={10} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" stroke={C.muted} fontSize={11} tickLine={false} axisLine={false} width={86} />
          <Tooltip contentStyle={TIP} formatter={(v) => v + " zones"} cursor={{ fill: "rgba(224,145,63,.08)" }} />
          <Bar dataKey="value" fill={C.accent} radius={[0, 5, 5, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VehicleBar({ shown }) {
  const data = compositionWeighted(shown, "top_vehicle", "count").slice(0, 6).map((d) => ({ name: cap(d.name), value: d.value }));
  return (
    <div className="chart-card">
      <h3>Dominant vehicle by violations</h3>
      <div className="sub">Where each zone's volume comes from</div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 14, left: 14, bottom: 2 }}>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" stroke={C.muted} fontSize={10} tickLine={false} axisLine={false} tickFormatter={fmtK} />
          <YAxis type="category" dataKey="name" stroke={C.muted} fontSize={11} tickLine={false} axisLine={false} width={86} />
          <Tooltip contentStyle={TIP} formatter={(v) => fmtInt(v) + " violations"} cursor={{ fill: "rgba(196,86,47,.08)" }} />
          <Bar dataKey="value" fill={C.brick} radius={[0, 5, 5, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---- the three problems → solution table -------------------------------- */
export function ProblemsTable({ stats, backtest }) {
  const m = (backtest && backtest.metrics) || {};
  const rows = [
    {
      prob: "Enforcement is patrol-based & reactive",
      hurt: "Patrols and 10 tow trucks chase yesterday's complaints; the evening peak goes unenforced.",
      fix: "A LightGBM model forecasts next-week hotspots per zone, so units pre-position before the jam forms.",
      proof: `${fmtPct(m["model@300"])} forecast capture`,
    },
    {
      prob: "No heatmap of violations vs. congestion impact",
      hurt: "A raw count map ranks a quiet lane the same as a choked arterial.",
      fix: "Every zone is weighted by traffic impact (severity × vehicle footprint × junction), not ticket count.",
      proof: `${fmtPct(stats.covPct)} of violations in ${stats.nZones} zones`,
    },
    {
      prob: "Difficult to prioritize enforcement zones",
      hurt: "Every zone looks equal, so scarce capacity is spread thin by legacy posting.",
      fix: "A ranked priority queue + chronic→DULT / emerging→enforce triage tells crews exactly where to go.",
      proof: `${stats.chronic} chronic + ${stats.emerging} emerging`,
    },
  ];
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr><th>Problem today</th><th>Why it hurts</th><th>How Parkalore solves it</th><th className="num">Live proof</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="prob">{r.prob}</td>
              <td className="hurt">{r.hurt}</td>
              <td className="fix">{r.fix}</td>
              <td className="proof num">{r.proof}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---- priority queue ----------------------------------------------------- */
const shortAction = (k) => (k === "chronic" ? "Structural" : k === "emerging" ? "Enforce" : "Monitor");

export function PriorityTable({ shown, metric, onSelect }) {
  const rows = priorityRows(shown, metric, 25);
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th className="num">#</th><th>Zone</th><th>Class</th>
            <th className="num">Impact</th><th className="num">Violations</th>
            <th className="num">Fcst/wk</th><th className="num">Repeat</th><th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={c.cell_id} className="clickable" onClick={() => onSelect(c)}>
              <td className="num rank">{i + 1}</td>
              <td className="zone">{c.station || c.cell_id}</td>
              <td><span className={`pill ${c.klass}`}>{c.klass}</span></td>
              <td className="num strong">{fmtInt(c.impact_score)}</td>
              <td className="num">{fmtInt(c.count)}</td>
              <td className="num">{fmtInt(c.pred_pressure)}</td>
              <td className="num">{fmtPct(c.repeat_share, 0)}</td>
              <td>{shortAction(c.klass)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---- triage door tables (tabbed) ---------------------------------------- */
export function TriageTables({ shown, onSelect }) {
  const [door, setDoor] = useState("enforcement");
  const cfg = {
    enforcement: { label: "Enforcement (emerging)", metric: "impact_score", head: "Impact", fmt: fmtInt },
    structural: { label: "Structural → DULT (chronic)", metric: "count", head: "Violations", fmt: fmtInt },
    waste: { label: "Operational waste (high reject)", metric: "reject_rate", head: "Reject %", fmt: (v) => fmtPct(v, 0) },
  };
  const rows = triageRows(shown, door, 15);
  const c = cfg[door];
  return (
    <div>
      <div className="toggle" style={{ position: "static", marginBottom: 12 }}>
        {Object.entries(cfg).map(([k, v]) => (
          <button key={k} className={door === k ? "active" : ""} onClick={() => setDoor(k)}>{v.label}</button>
        ))}
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr><th className="num">#</th><th>Zone</th><th>Class</th><th>Pattern</th><th className="num">{c.head}</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No zones in this door for the current selection.</td></tr>}
            {rows.map((r, i) => (
              <tr key={r.cell_id} className="clickable" onClick={() => onSelect(r)}>
                <td className="num rank">{i + 1}</td>
                <td className="zone">{r.station || r.cell_id}</td>
                <td><span className={`pill ${r.klass}`}>{r.klass}</span></td>
                <td style={{ color: "var(--muted)" }}>{ARCH_SHORT[r.archetype] || r.archetype}</td>
                <td className="num strong">{c.fmt(r[c.metric])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---- click-to-inspect detail -------------------------------------------- */
function Metric({ label, value, accent }) {
  return (
    <div className={`dmetric ${accent ? "accent" : ""}`}>
      <div className="dm-v num">{value}</div>
      <div className="dm-k">{label}</div>
    </div>
  );
}

export function CellDetail({ cell, rankTotal, onClose }) {
  if (!cell) return null;
  const reasons = impactReasons(cell);
  const tier = actionTier(cell.klass);
  return (
    <div className="detail" role="dialog" aria-label={`Detail for ${cell.station || cell.cell_id}`}>
      <button className="detail-x" onClick={onClose} aria-label="Close">×</button>
      <div className="detail-head">
        <span className={`pill ${cell.klass}`}>{cell.klass}</span>
        <h2>{cell.station || cell.cell_id}</h2>
        <div className="detail-sub">cell {cell.cell_id} · #{cell.impact_rank} of {rankTotal.toLocaleString()} by impact</div>
      </div>
      <div className="detail-metrics">
        <Metric label="Impact score" value={fmtInt(cell.impact_score)} accent />
        <Metric label="Forecast / wk" value={fmtInt(cell.pred_pressure)} />
        <Metric label="Violations" value={fmtInt(cell.count)} />
      </div>
      <div className="detail-arch">
        <span className="k">Pattern</span>
        {ARCHETYPE[cell.archetype] || cell.archetype} Top vehicle: <b>{cap(cell.top_vehicle)}</b>.
      </div>
      <div className="detail-why">
        <h3>Why this zone scores high</h3>
        {reasons.map((r, i) => (
          <div className={`why ${r.strong ? "strong" : ""}`} key={r.label} style={{ animationDelay: `${i * 55}ms` }}>
            <div className="why-label">{r.label}</div>
            <div className="why-text">{r.text}</div>
          </div>
        ))}
      </div>
      <div className={`detail-action ${cell.klass}`}>
        <div className="k">Recommended action</div>
        <div className="action-name">{tier.name}</div>
        <div className="action-note">{tier.note}</div>
      </div>
    </div>
  );
}
