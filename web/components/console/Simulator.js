"use client";
import { useMemo, useState } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from "recharts";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct, rankedCapture, coverageSeries } from "../../lib/analytics";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Seg, Select, Skeleton } from "../ui";

const COL = { accent: "#e0913f", gold: "#f2c14e", brick: "#c4562f", maroon: "#8f1d1d", muted: "#a89e8d", line: "#322c24", line2: "#463e32", text: "#f4efe6" };
const TIP = { background: "rgba(20,18,15,.96)", border: `1px solid ${COL.line2}`, borderRadius: 10, fontSize: 12, color: COL.text };

export function Simulator() {
  const { data, loading } = useConsole();
  const [n, setN] = useState(150);
  const [metric, setMetric] = useState("impact");
  const [klass, setKlass] = useState("all");
  const [area, setArea] = useState("all");

  const cells = data?.cells || [];

  const areas = useMemo(() => {
    const m = {};
    cells.forEach((c) => { if (c.station) m[c.station] = true; });
    return [{ value: "all", label: "All areas" }, ...Object.keys(m).sort().map((s) => ({ value: s, label: s }))];
  }, [cells]);

  const pool = useMemo(() => {
    let p = cells;
    if (klass !== "all") p = p.filter((c) => c.klass === klass);
    if (area !== "all") p = p.filter((c) => c.station === area);
    return p;
  }, [cells, klass, area]);

  const cap = useMemo(() => (pool.length ? rankedCapture(pool, metric, n) : null), [pool, metric, n]);
  // status-quo baseline: a non-predictive list ranks by raw historical ticket count
  const base = useMemo(() => (pool.length ? rankedCapture(pool, "count", n) : null), [pool, n]);
  const series = useMemo(() => (pool.length ? coverageSeries(pool, metric) : []), [pool, metric]);

  if (loading || !data) return <div className="workspace"><Skeleton h={440} /></div>;

  const maxN = Math.min(pool.length || 1, 600);
  const cappedN = Math.min(n, maxN);
  const impactGain = cap && base ? (cap.impactPct - base.impactPct) : 0;

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="What-if planner" title="Coverage simulator"
        sub="Pre-position a fleet to the top-N hotspots and see how much of the city you reach — and what ranking by traffic impact buys you over today's count-based hotspot list. A coverage planner, not an outcome predictor (we have no post-tow outcome data)." />

      <Card>
        <div className="sim-controls">
          <div className="field">
            <label>Zones covered (fleet size) · <b style={{ color: "var(--text)" }}>{cappedN}</b> of {pool.length.toLocaleString()}</label>
            <input type="range" min="10" max={maxN} step="5" value={cappedN}
              onChange={(e) => setN(Number(e.target.value))} style={{ accentColor: "var(--accent)", width: "100%" }} />
          </div>
          <div className="field">
            <label>Rank by</label>
            <Seg ariaLabel="Metric" value={metric} onChange={setMetric}
              options={[{ value: "impact", label: "Impact" }, { value: "risk", label: "Forecast" }, { value: "count", label: "Count" }]} />
          </div>
          <div className="field">
            <label>Zone class</label>
            <Seg ariaLabel="Class" value={klass} onChange={setKlass}
              options={[{ value: "all", label: "All" }, { value: "chronic", label: "Chronic" }, { value: "emerging", label: "Emerging" }]} />
          </div>
          <div className="field">
            <label>Area</label>
            <Select value={area} onChange={setArea} options={areas} ariaLabel="Area filter" />
          </div>
        </div>
      </Card>

      <div className="tiles">
        <StatTile label="Zones covered" value={fmtInt(cap?.nZones)} sub={`${fmtInt(cap?.chronic)} chronic in the set`} accent icon="truck" />
        <StatTile label="Violations captured" value={fmtPct(cap?.violPct, 1)} sub="of city ticket volume" icon="spark" />
        <StatTile label="Impact captured" value={fmtPct(cap?.impactPct, 1)} sub="of city congestion impact" accent icon="model" />
        <StatTile label="vs count-ranked list" value={`${impactGain >= 0 ? "+" : ""}${(impactGain * 100).toFixed(1)} pts`}
          sub="extra impact at the same fleet size" icon="check" />
      </div>

      <Card title="Coverage curve" sub={`Cumulative share of the city captured as you add zones, ranked by ${metric}. The marker is your current fleet size.`}>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={series} margin={{ top: 8, right: 14, left: -8, bottom: 2 }}>
            <defs>
              <linearGradient id="simImpact" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COL.accent} stopOpacity={0.3} />
                <stop offset="100%" stopColor={COL.accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={COL.line} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="n" stroke={COL.muted} fontSize={10} tickLine={false} axisLine={false}
              type="number" domain={[0, maxN]} />
            <YAxis stroke={COL.muted} fontSize={10} unit="%" tickLine={false} axisLine={false} domain={[0, 100]} />
            <Tooltip contentStyle={TIP} formatter={(v, name) => [`${v.toFixed(1)}%`, name]} labelFormatter={(l) => `top ${l} zones`} />
            <ReferenceLine x={cappedN} stroke={COL.gold} strokeDasharray="4 3"
              label={{ value: `you: ${cappedN}`, fill: COL.gold, fontSize: 10, position: "top" }} />
            <Area type="monotone" dataKey="impact" name="Impact" stroke={COL.accent} strokeWidth={2.6} fill="url(#simImpact)" />
            <Line type="monotone" dataKey="viol" name="Violations" stroke={COL.brick} dot={false} strokeWidth={1.8} strokeDasharray="5 4" />
          </ComposedChart>
        </ResponsiveContainer>
        <div className="chart-note" style={{ marginTop: 6 }}>
          At <b>{cappedN}</b> zones, the {metric}-ranked plan reaches <b>{fmtPct(cap?.impactPct, 1)}</b> of the city's congestion impact and <b>{fmtPct(cap?.violPct, 1)}</b> of raw violations.
          {metric === "impact" && impactGain > 0.0005 && (
            <> Ranking by impact instead of raw ticket count captures <b>{(impactGain * 100).toFixed(1)} pts</b> more impact for the same fleet — the cost is a little raw-ticket coverage, by design.</>
          )}
        </div>
      </Card>
    </div>
  );
}
