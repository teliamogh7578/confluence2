"use client";
import { useMemo, useState } from "react";
import {
  BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList,
} from "recharts";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct } from "../../lib/analytics";
import { downloadCSV } from "../../lib/actions";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Button, DataTable, Drawer, Icon, Skeleton, useToast } from "../ui";
import { CellInspector } from "./CellInspector";

const COL = { accent: "#e0913f", gold: "#f2c14e", brick: "#c4562f", maroon: "#8f1d1d", muted: "#a89e8d", line: "#322c24", line2: "#463e32", text: "#f4efe6" };
const TIP = { background: "rgba(20,18,15,.96)", border: `1px solid ${COL.line2}`, borderRadius: 10, fontSize: 12, color: COL.text };

const SHORT = {
  "Early": "Early · 0–6", "Morning-peak": "Morning · 6–12", "Midday": "Midday · 12–17",
  "Evening-peak": "Evening · 17–22", "Night": "Night · 22–24",
};
const ARCH_LABEL = {
  "office-morning": "Office / commuter (AM)", "school-midday": "School midday",
  "early-clearing": "Early market / loading", "mixed": "Mixed pattern",
};
// the evening peak bar is the alarming one; the dominant morning bar is the foil.
const barColor = (k) => (k === "Evening-peak" ? COL.maroon : k === "Morning-peak" ? COL.gold : COL.accent);

export function BiasView() {
  const { data, loading, selected, setSelected } = useConsole();
  const [picked, setPicked] = useState(null); // the full cell behind a leaderboard row
  const { push } = useToast();

  const cellById = useMemo(
    () => Object.fromEntries((data?.cells || []).map((c) => [c.cell_id, c])), [data]);

  if (loading || !data || !data.bias) return <div className="workspace"><Skeleton h={440} /></div>;

  const bias = data.bias;
  const b = bias.blind_spot;
  const curve = bias.supply_curve.map((r) => ({ name: SHORT[r.daypart] || r.daypart, share: +(r.share * 100).toFixed(2), count: r.count, key: r.daypart }));
  const board = bias.gap_leaderboard || [];
  const archTotal = (bias.archetype_mix || []).reduce((s, a) => s + a.n, 0) || 1;

  const openRow = (r) => { setPicked(r); setSelected(cellById[r.cell_id] || null); };

  const exportBoard = () => {
    downloadCSV("parkalore-evening-probe-targets.csv", board, [
      { label: "Rank", value: (r) => r.gap_rank },
      { label: "Zone", value: (r) => r.station || r.cell_id },
      { label: "Cell", value: (r) => r.cell_id },
      { label: "Class", value: (r) => r.klass },
      { label: "Impact", value: (r) => r.impact_score },
      { label: "Midday share %", value: (r) => (r.midday_share * 100).toFixed(1) },
      { label: "Evening share %", value: (r) => (r.observed_evening_share * 100).toFixed(2) },
      { label: "Gap score", value: (r) => r.gap_score },
    ]);
    push("Probe targets exported", { sub: "parkalore-evening-probe-targets.csv", tone: "ok" });
  };

  const columns = [
    { key: "gap_rank", label: "#", num: true, render: (r) => <span className="rk">{r.gap_rank}</span> },
    { key: "station", label: "Zone", render: (r) => <span>{r.station || r.cell_id}</span> },
    { key: "klass", label: "Class", render: (r) => <Badge status={r.klass === "chronic" ? "assigned" : r.klass === "emerging" ? "danger" : "open"}>{r.klass}</Badge> },
    { key: "impact_score", label: "Impact", num: true, sortable: true, render: (r) => <span className="strong mono">{fmtInt(r.impact_score)}</span> },
    { key: "midday_share", label: "Midday", num: true, sortable: true, render: (r) => <span className="mono">{fmtPct(r.midday_share, 0)}</span> },
    { key: "observed_evening_share", label: "Evening now", num: true, sortable: true, render: (r) => <span className="mono" style={{ color: "var(--danger, #c4562f)" }}>{fmtPct(r.observed_evening_share, 2)}</span> },
    { key: "gap_score", label: "Probe score", num: true, sortable: true, render: (r) => <b className="mono">{fmtInt(r.gap_score)}</b> },
  ];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Coverage gap" title="The enforcement blind spot"
        sub="Our data measures when officers issue tickets, not when violations happen. Enforcement runs dawn-to-noon; the evening congestion peak goes almost unwatched. This view makes that bias measurable — and points the reserved evening probe unit at the zones most worth testing."
        actions={<Button icon="download" onClick={exportBoard}>Export probe targets</Button>} />

      <div className="tiles">
        <StatTile label="Enforcement before noon" value={fmtPct(b.dawn_to_noon_share, 0)} sub="of all tickets issued 0–noon" accent icon="clock" />
        <StatTile label="Peak shift" value={fmtPct(b.peak_share, 0)} sub={`${SHORT[b.peak_daypart] || b.peak_daypart}`} icon="spark" />
        <StatTile label="Evening-peak coverage" value={fmtPct(b.evening_share, 2)} sub="17–22h · worst congestion window" accent icon="alert" />
        <StatTile label="Morning : evening" value={b.peak_to_evening_ratio ? `${b.peak_to_evening_ratio}×` : "—"} sub="enforcement imbalance" icon="model" />
      </div>

      <Card title="When enforcement actually happens" sub="Citywide share of bookings by time of day — purely descriptive, straight from the 298k records. No assumptions.">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={curve} margin={{ top: 18, right: 16, left: -8, bottom: 2 }}>
            <CartesianGrid stroke={COL.line} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="name" stroke={COL.muted} fontSize={11} tickLine={false} axisLine={false} interval={0} />
            <YAxis stroke={COL.muted} fontSize={10} unit="%" tickLine={false} axisLine={false} />
            <Tooltip contentStyle={TIP} cursor={{ fill: "rgba(224,145,63,.06)" }}
              formatter={(v, n, p) => [`${v}%  (${fmtInt(p.payload.count)} bookings)`, "Share"]} />
            <Bar dataKey="share" radius={[5, 5, 0, 0]} maxBarSize={74}>
              {curve.map((d) => <Cell key={d.key} fill={barColor(d.key)} />)}
              <LabelList dataKey="share" position="top" fill={COL.text} fontSize={11}
                formatter={(v) => (v < 1 ? v.toFixed(2) + "%" : v.toFixed(0) + "%")} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="chart-note" style={{ marginTop: 6 }}>
          The evening peak (maroon) gets <b>{fmtPct(b.evening_share, 2)}</b> of enforcement versus <b>{fmtPct(b.peak_share, 0)}</b> in the morning —
          a <b>{b.peak_to_evening_ratio}×</b> imbalance. That is a coverage decision, not an absence of vehicles.
        </div>
      </Card>

      <Card title="Why the evening is hiding violations" sub="Land-use mix of the active hotspots, inferred from each zone's own violation timing. Market, office and commuter zones structurally generate after-hours trips that dawn-to-noon enforcement never sees.">
        <div className="arch-rows">
          {(bias.archetype_mix || []).map((a) => (
            <div className="arch-row" key={a.archetype}>
              <span className="arch-name">{ARCH_LABEL[a.archetype] || a.archetype}</span>
              <span className="arch-bar"><span style={{ width: `${(a.n / archTotal * 100).toFixed(1)}%` }} /></span>
              <span className="arch-n mono">{fmtInt(a.n)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Evening probe targets" sub="High-impact, commercially-active zones currently watched only in daylight — ranked by an in-dataset probe score (impact × midday/evening commercial weight × persistence). The best places to send the one reserved evening tow unit. Click a zone to inspect it.">
        <DataTable columns={columns} rows={board} onRowClick={openRow} rowKey={(r) => r.cell_id}
          initialSort={{ key: "gap_score", dir: "desc" }}
          empty={<div className="empty"><Icon name="clock" size={24} /><div className="e-title">No probe targets</div></div>} />
        <p className="muted" style={{ fontSize: "var(--t-xs)", lineHeight: 1.6, marginTop: 10 }}>
          {bias.method_note}
        </p>
      </Card>

      <Drawer open={!!selected} title={selected?.station || picked?.station || picked?.cell_id}
        sub={selected ? `${fmtInt(selected.count)} violations · ${fmtPct(picked?.observed_evening_share, 2)} evening today` : ""}
        onClose={() => { setSelected(null); setPicked(null); }}>
        {selected ? <CellInspector cell={selected} /> : null}
      </Drawer>
    </div>
  );
}
