"use client";
import { useMemo } from "react";
import {
  AreaChart, Area, Line, ComposedChart, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { fmtInt, fmtPct, fmtK } from "../lib/analytics";

const C = {
  accent: "#e0913f", gold: "#f2c14e", brick: "#c4562f", maroon: "#8f1d1d",
  resident: "#e0913f", roaming: "#cf5a36", muted: "#a89e8d", text: "#f4efe6", line: "#322c24", line2: "#463e32",
};
const TIP = { background: "rgba(20,18,15,.96)", border: `1px solid ${C.line2}`, borderRadius: 10, fontSize: 12, color: C.text };
const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

function Stat({ k, v, sub, accent }) {
  return (
    <div className={`stat ${accent ? "accent" : ""}`}>
      <div className="sv">{v}</div>
      <div className="sk">{k}</div>
      {sub && <div className="ss">{sub}</div>}
    </div>
  );
}

/* ---- F6 - deployment plan ------------------------------------------------ */
export function DeployPlan({ plan, cells, onSelect }) {
  const byId = useMemo(() => Object.fromEntries((cells || []).map((c) => [c.cell_id, c])), [cells]);
  if (!plan) return null;
  const s = plan.summary;
  const nCells = cells ? cells.length : 0;
  const concentration = nCells && s.cells_covered
    ? s.impact_captured_share / (s.cells_covered / nCells) : 0;
  const evening = s.daypart_mix["Evening-peak"] || 0;

  return (
    <div>
      <div className="statrow">
        <Stat k="Tow units placed" v={plan.k} sub="the live fleet (K=10)" accent />
        <Stat k="Distinct zones covered" v={s.cells_covered} sub={`of ${nCells.toLocaleString()} active`} />
        <Stat k="City impact captured" v={fmtPct(s.impact_captured_share)}
          sub={`≈${concentration.toFixed(0)}× a random zone - these few cells carry it`} accent />
        <Stat k="Evening blind-spot probes" v={evening}
          sub="units sent into the 0.2% un-enforced peak" />
      </div>

      <div className="mixpills">
        {Object.entries(s.daypart_mix).map(([d, n]) => (
          <span key={d} className="pill shift">{d} · {n}</span>
        ))}
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th className="num">Unit</th><th>Shift</th><th>Zone</th><th>Class</th>
              <th className="num">Fcst viol.</th><th className="num">Expected impact</th>
            </tr>
          </thead>
          <tbody>
            {plan.plan.map((u) => {
              const cell = byId[u.cell_id];
              return (
                <tr key={u.unit} className={cell ? "clickable" : ""} onClick={() => cell && onSelect(cell)}>
                  <td className="num"><span className="pill unit">#{u.unit}</span></td>
                  <td><span className="pill shift">{u.daypart}</span></td>
                  <td className="zone">{u.station || u.cell_id}<div className="mono-hash">{u.cell_id}</div></td>
                  <td><span className={`pill ${u.klass}`}>{u.klass}</span></td>
                  <td className="num">{fmtInt(u.expected_violations)}</td>
                  <td className="num strong">{fmtInt(u.expected_impact)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---- F7 - repeat-offender watchlist ------------------------------------- */
export function OffenderWatchlist({ data }) {
  if (!data) return null;
  const s = data.summary;
  const residentN = Math.round(s.n_repeat * s.resident_share);
  const roamingN = s.n_repeat - residentN;
  const donut = [
    { name: "Resident", value: residentN, fill: C.resident },
    { name: "Roaming", value: roamingN, fill: C.roaming },
  ];

  return (
    <div>
      <div className="statrow">
        <Stat k="Repeat plates" v={fmtK(s.n_repeat)} sub={`${fmtPct(s.repeat_plate_share)} of all ${fmtK(s.n_plates)} plates`} accent />
        <Stat k="Their share of all violations" v={fmtPct(s.repeat_volume_share)} sub="a few plates, a third of the problem" accent />
        <Stat k="Resident (fixed-location)" v={fmtPct(s.resident_share)} sub={`re-offend within ${s.radius_m} m - a place fix`} />
        <Stat k="Worst single plate" v={s.worst_count} sub="bookings on one vehicle" />
      </div>

      <div className="charts">
        <div className="chart-card">
          <h3>Resident vs roaming</h3>
          <div className="sub">Place-based fix vs. plate-based escalation</div>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={donut} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={2} stroke="none">
                {donut.map((d) => <Cell key={d.name} fill={d.fill} />)}
              </Pie>
              <Tooltip contentStyle={TIP} formatter={(v, n) => [fmtInt(v) + " plates", n]} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card span2">
          <h3>Watchlist - highest-impact repeat offenders</h3>
          <div className="sub">Plates anonymised (sha1). Ranked by cumulative traffic impact.</div>
          <div className="tbl-wrap" style={{ border: "none" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th className="num">#</th><th>Plate</th><th>Type</th>
                  <th className="num">Bookings</th><th className="num">Zones</th>
                  <th className="num">Spread</th><th>Home station</th><th className="num">Impact</th>
                </tr>
              </thead>
              <tbody>
                {data.watchlist.slice(0, 12).map((r, i) => (
                  <tr key={r.plate_hash}>
                    <td className="num rank">{i + 1}</td>
                    <td className="mono-hash">{r.plate_hash}</td>
                    <td><span className={`pill ${r.kind}`}>{r.kind}</span></td>
                    <td className="num strong">{r.count}</td>
                    <td className="num">{r.n_cells}</td>
                    <td className="num">{r.spread_m} m</td>
                    <td className="zone">{r.station || "-"}</td>
                    <td className="num">{fmtInt(r.impact)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---- F8 - booking-quality / operational waste --------------------------- */
export function QualityPanel({ data }) {
  if (!data) return null;
  const lift = (data.lift_curve || []).map((p) => ({
    reviewed: p.reviewed * 100, caught: p.caught * 100, random: p.reviewed * 100,
  }));
  // a readable operating point: reviewing the riskiest ~half
  const mid = data.lift_curve.find((p) => p.reviewed >= 0.5) || { reviewed: 0.5, caught: 0.5 };
  const maxRate = Math.max(...(data.drivers || []).map((d) => d.reject_rate), 0.0001);

  return (
    <div>
      <div className="statrow">
        <Stat k="Bookings rejected at QC" v={fmtPct(data.base_reject_rate)} sub={`tested on ${data.test_period} · ${fmtK(data.n_validated_test)} validated`} accent />
        <Stat k="Risk model" v={data.auc.toFixed(2)} sub={`AUC · ${data.model.split("(")[0].trim()}`} />
        <Stat k="Triage win" v={fmtPct(mid.caught)} sub={`of rejects caught by reviewing the riskiest ${fmtPct(mid.reviewed, 0)}`} accent />
        <Stat k="Top reject driver" v={cap(data.drivers?.[0]?.segment) || "-"} sub={data.drivers?.[0] ? `${fmtPct(data.drivers[0].reject_rate)} rejected (${data.drivers[0].lift}× base)` : ""} />
      </div>

      <div className="quality-grid">
        <div className="chart-card">
          <h3>Triage payoff - review the riskiest first</h3>
          <div className="sub">Share of all rejections caught as you review bookings ranked by predicted risk. The straight line is reviewing at random.</div>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={lift} margin={{ top: 6, right: 12, left: -10, bottom: 2 }}>
              <defs>
                <linearGradient id="lift" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.accent} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="reviewed" stroke={C.muted} fontSize={10} unit="%" tickLine={false} />
              <YAxis stroke={C.muted} fontSize={10} unit="%" tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TIP} formatter={(v) => v.toFixed(0) + "%"} labelFormatter={(l) => `review ${l.toFixed(0)}%`} />
              <Line type="monotone" dataKey="random" stroke={C.muted} dot={false} strokeWidth={1.2} strokeDasharray="5 4" />
              <Area type="monotone" dataKey="caught" stroke={C.accent} strokeWidth={2.6} fill="url(#lift)" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <h3>What gets rejected</h3>
          <div className="sub">Segments with the highest QC-rejection rate (train window)</div>
          <div className="tbl-wrap" style={{ border: "none" }}>
            <table className="tbl" style={{ minWidth: 0 }}>
              <thead><tr><th>Segment</th><th className="num">Reject</th></tr></thead>
              <tbody>
                {(data.drivers || []).slice(0, 8).map((d) => (
                  <tr key={d.feature + d.segment}>
                    <td><b style={{ color: C.text, fontWeight: 500 }}>{cap(d.segment)}</b><div className="mono-hash">{d.feature}</div></td>
                    <td className="num">
                      <span className="bar-inline" style={{ width: 54 }}>
                        <span style={{ width: `${(d.reject_rate / maxRate) * 100}%` }} />
                      </span>{" "}
                      {fmtPct(d.reject_rate, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
