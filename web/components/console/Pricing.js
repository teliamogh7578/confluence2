"use client";
import { useMemo, useState } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from "recharts";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt } from "../../lib/analytics";
import { downloadCSV } from "../../lib/actions";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Button, Seg, DataTable, Icon, Skeleton, useToast } from "../ui";

const COL = { accent: "#e0913f", gold: "#f2c14e", brick: "#c4562f", muted: "#a89e8d", line: "#322c24", line2: "#463e32", text: "#f4efe6" };
const TIP = { background: "rgba(20,18,15,.96)", border: `1px solid ${COL.line2}`, borderRadius: 10, fontSize: 12, color: COL.text };
const rupee = (n) => (n == null ? "-" : "₹" + Math.round(n).toLocaleString("en-IN"));
const rupeeShort = (n) => (n == null ? "-" : "₹" + (n / 100000).toFixed(1) + "L");

export function Pricing() {
  const { data, loading } = useConsole();
  const { push } = useToast();
  const pr = data?.pricing;

  const byZone = useMemo(() => (pr?.by_zone || []).slice(0, 10), [pr]);
  const maxZone = Math.max(1, ...byZone.map((z) => z.revenue_year));
  const [mult, setMult] = useState(2);

  if (loading || !data || !pr) return <div className="workspace"><Skeleton h={440} /></div>;

  const a = pr.assumptions || {};
  const pres = pr.price_response || [];
  const sel = pres.find((r) => r.mult === mult) || pres[0];
  const baseRev = pres[0]?.revenue_year || pr.total_revenue_left_on_table_year;
  const upliftPct = sel && baseRev ? Math.round((sel.revenue_year / baseRev - 1) * 100) : 0;
  const exportPlan = () => {
    downloadCSV("parkalore-pricing-plan.csv", pr.plan, [
      { label: "Road", value: (r) => r.road },
      { label: "Land use", value: (r) => r.land_use },
      { label: "Vehicle class", value: (r) => r.vehicle_class },
      { label: "Price /hr (INR)", value: (r) => r.recommended_price_per_hr },
      { label: "Est events/day", value: (r) => r.est_events_per_day },
      { label: "Revenue potential /yr (INR)", value: (r) => r.revenue_potential_year },
      { label: "Cell", value: (r) => r.cell_id },
    ]);
    push("Pricing plan exported", { sub: "parkalore-pricing-plan.csv", tone: "ok" });
  };

  const columns = [
    { key: "rk", label: "#", num: true, render: (_, i) => <span className="rk">{i + 1}</span> },
    { key: "road", label: "Road", render: (r) => r.road },
    { key: "land_use", label: "Land use", render: (r) => <span className="muted">{r.land_use}</span> },
    { key: "vehicle_class", label: "Veh", render: (r) => <span className="muted">{r.vehicle_class}</span> },
    { key: "recommended_price_per_hr", label: "Price/hr", num: true, render: (r) => <span className="mono">{rupee(r.recommended_price_per_hr)}</span> },
    { key: "est_events_per_day", label: "Events/day", num: true, sortable: true, render: (r) => <span className="mono">{r.est_events_per_day}</span> },
    { key: "revenue_potential_year", label: "Revenue/yr", num: true, sortable: true, render: (r) => <b className="mono">{rupee(r.revenue_potential_year)}</b> },
  ];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Pricing & revenue" title="Paid-parking opportunity"
        sub="Where to introduce paid on-street parking on commercial hotspots, and the revenue currently left on the table. Operationalises the demand-based pricing DULT Policy 2.0 mandates - which no Indian city actually runs yet."
        actions={<Button icon="download" onClick={exportPlan}>Export pricing plan</Button>} />

      <div className="tiles">
        <StatTile label="Revenue left on table" value={rupee(pr.total_revenue_left_on_table_year)} sub="/yr on these commercial chronic spots (estimate)" accent icon="rupee" />
        <StatTile label="Priceable hotspots" value={fmtInt(pr.n_priceable)} sub="commercial, on-street parking allowed" accent icon="pin" />
        <StatTile label="Target occupancy" value={`${Math.round((pr.target_occupancy || 0.85) * 100)}%`} sub="SFpark-style pricing target" icon="spark" />
        <StatTile label="Top zone" value={byZone[0]?.zone || "-"} sub={byZone[0] ? `${rupee(byZone[0].revenue_year)}/yr` : ""} icon="map" />
      </div>

      {pres.length > 0 && (
        <Card title="Demand-managed pricing simulator"
          sub="Raise the tariff and watch revenue rise while demand (occupancy) falls toward the ~85% target — the SFpark tradeoff. Elasticity is a labelled prior, so this is a planning estimate.">
          <div className="wl-toolbar" style={{ marginBottom: 14 }}>
            <span className="muted" style={{ fontSize: "var(--t-sm)" }}>Tariff × base DULT rate</span>
            <Seg ariaLabel="Tariff multiplier" value={mult} onChange={(v) => setMult(Number(v))}
              options={[{ value: 1, label: "1×" }, { value: 1.5, label: "1.5×" }, { value: 2, label: "2×" }, { value: 2.5, label: "2.5×" }, { value: 3, label: "3×" }]} />
          </div>
          <div className="tiles">
            <StatTile label="Revenue / yr" value={rupee(sel?.revenue_year)} sub={`${upliftPct >= 0 ? "+" : ""}${upliftPct}% vs base tariff`} accent icon="rupee" />
            <StatTile label="Demand retained" value={`${Math.round((sel?.demand_retained || 0) * 100)}%`} sub="of paid sessions" icon="spark" />
            <StatTile label="Curb freed" value={`${Math.round((sel?.curb_freed || 0) * 100)}%`} sub="demand priced off the kerb = relief" accent icon="check" />
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={pres} margin={{ top: 8, right: 10, left: -6, bottom: 2 }}>
              <defs>
                <linearGradient id="revg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COL.accent} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={COL.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={COL.line} strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="mult" stroke={COL.muted} fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => v + "×"} />
              <YAxis yAxisId="r" stroke={COL.muted} fontSize={10} tickLine={false} axisLine={false} tickFormatter={rupeeShort} />
              <YAxis yAxisId="d" orientation="right" stroke={COL.muted} fontSize={10} tickLine={false} axisLine={false} domain={[0, 1]} tickFormatter={(v) => Math.round(v * 100) + "%"} />
              <Tooltip contentStyle={TIP} labelFormatter={(l) => `${l}× base tariff`}
                formatter={(v, n) => (n === "Demand retained" ? Math.round(v * 100) + "%" : rupee(v))} />
              <ReferenceLine yAxisId="r" x={mult} stroke={COL.gold} strokeDasharray="4 3" />
              <Area yAxisId="r" type="monotone" dataKey="revenue_year" name="Revenue/yr" stroke={COL.accent} strokeWidth={2.4} fill="url(#revg)" />
              <Line yAxisId="d" type="monotone" dataKey="demand_retained" name="Demand retained" stroke={COL.brick} strokeWidth={1.8} dot={false} strokeDasharray="5 4" />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="chart-note" style={{ marginTop: 6 }}>
            At <b>{mult}×</b> the base tariff, these {fmtInt(pr.n_priceable)} hotspots yield <b>{rupee(sel?.revenue_year)}/yr</b> and price <b>{Math.round((sel?.curb_freed || 0) * 100)}%</b> of demand off the kerb.
            Demand is inelastic (ε={a.elasticity_prior}) so a higher tariff lifts revenue <i>and</i> relieves congestion — the binding limit is political/occupancy, not revenue.
          </div>
        </Card>
      )}

      <Card title="How pricing works (SFpark-style)" sub={pr.adjustment_rule}>
        <p className="muted" style={{ fontSize: "var(--t-sm)", lineHeight: 1.6 }}>
          Set the lowest price that keeps roughly one space free per block. It is an availability & compliance tool,
          not a revenue grab - in SFpark, average prices actually fell. Recycle revenue to the neighbourhood
          (footpaths, transit) to make it politically durable.
        </p>
      </Card>

      <div className="two-col">
        <Card title="Revenue by zone" sub="Top police-station areas by annual potential">
          <div className="arch-rows">
            {byZone.map((z) => (
              <div className="arch-row" key={z.zone}>
                <span className="arch-name">{z.zone}</span>
                <span className="arch-bar"><span style={{ width: `${(z.revenue_year / maxZone * 100).toFixed(0)}%` }} /></span>
                <span className="arch-n mono">{rupee(z.revenue_year)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Assumptions (every number here is one)" sub="No price / occupancy / dwell exists in the data - these are labelled priors">
          <div className="assume-grid">
            <div><span className="ak">Tariff basis</span><span className="av">{a.tariff_basis}</span></div>
            <div><span className="ak">Price /hr</span><span className="av mono">2W {rupee(a.price_per_hr_inr?.two_wheeler)} - car {rupee(a.price_per_hr_inr?.car)}</span></div>
            <div><span className="ak">Assumed dwell</span><span className="av mono">car {a.assumed_dwell_hr?.car}h, 2W {a.assumed_dwell_hr?.two_wheeler}h</span></div>
            <div><span className="ak">Conversion (illegal to paid)</span><span className="av mono">{Math.round((a.conversion_rate || 0) * 100)}%</span></div>
            <div><span className="ak">Evening undercount uplift</span><span className="av mono">x{a.evening_undercount_uplift}</span></div>
            <div><span className="ak">Elasticity prior</span><span className="av mono">{a.elasticity_prior}</span></div>
            <div><span className="ak">Operating days/yr</span><span className="av mono">{a.operating_days_per_year}</span></div>
          </div>
        </Card>
      </div>

      <Card title="Priceable hotspots" sub="Commercial chronic spots ranked by annual revenue potential">
        <DataTable columns={columns} rows={pr.plan} rowKey={(r) => r.cell_id}
          initialSort={{ key: "revenue_potential_year", dir: "desc" }}
          empty={<div className="empty"><Icon name="rupee" size={22} /><div className="e-title">No priceable cells</div></div>} />
        <p className="muted" style={{ fontSize: "var(--t-xs)", lineHeight: 1.6, marginTop: 10 }}>{pr.note}</p>
      </Card>
    </div>
  );
}
