"use client";
import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useConsole, ROLES } from "../../context/ConsoleProvider";
import { selectHotspots } from "../../lib/hotspots";
import { fmtInt, fmtK, fmtPct } from "../../lib/analytics";
import { StatTile, Card, Icon, Drawer, Skeleton } from "../ui";
import { CellInspector } from "./CellInspector";

const MapView = dynamic(() => import("../MapView"), { ssr: false });

function buildKpis(role, d, derived) {
  const m = d.backtest?.metrics || {};
  const capture = m["model@300"] ?? m["persistence@300"];
  const all = {
    forecastLoad: { label: "Forecast load · next wk", value: fmtK(derived.forecastLoad), sub: "model-predicted violations", accent: true, icon: "spark" },
    hotspots: { label: "Active hotspots", value: fmtInt(derived.hotspots), sub: `${d.meta.chronic_cells} chronic · rest emerging`, icon: "map" },
    fleet: { label: "Fleet dispatched", value: `${derived.assigned}/${d.deploy?.k ?? 10}`, sub: "tow units assigned today", icon: "truck" },
    evening: { label: "Evening enforcement", value: "0.2%", sub: "17–22h blind spot - probed by 1 unit", icon: "clock" },
    chronic: { label: "Chronic zones", value: fmtInt(d.meta.chronic_cells), sub: "recur every month → structural", accent: true, icon: "orders" },
    openOrders: { label: "Open work orders", value: fmtInt(derived.openOrders), sub: `${derived.resolvedOrders} resolved`, icon: "orders" },
    repeat: { label: "Repeat-offender share", value: fmtPct(d.offenders?.summary?.repeat_volume_share, 0), sub: "of all violations", icon: "watch" },
    reject: { label: "QC reject waste", value: fmtPct(d.quality?.base_reject_rate, 0), sub: "validated bookings rejected", icon: "quality" },
    records: { label: "Records analysed", value: fmtK(d.meta.n_rows), sub: d.meta.data_range, accent: true, icon: "model" },
    capture: { label: "Forecast capture @300", value: fmtPct(capture), sub: "beats last-month patrol", icon: "spark" },
    coverage: { label: "Fleet impact coverage", value: d.deploy ? fmtPct(d.deploy.summary.impact_captured_share, 0) : "-", sub: "city shift-impact, 10 trucks", icon: "truck" },
  };
  const sets = {
    dispatcher: ["forecastLoad", "hotspots", "fleet", "evening"],
    planner: ["chronic", "openOrders", "repeat", "reject"],
    commissioner: ["records", "capture", "coverage", "repeat"],
  };
  return (sets[role] || sets.dispatcher).map((k) => all[k]);
}

export function Overview() {
  const { data, loading, role, metric, setSelected, selected, assignments, orderStatus } = useConsole();

  const derived = useMemo(() => {
    if (!data) return {};
    const cells = data.cells;
    const orderIds = [...(data.structural || []), ...(data.enforcement || [])].map((r) => r.cell_id);
    const resolvedOrders = orderIds.filter((id) => orderStatus?.[id]?.status === "resolved").length;
    return {
      forecastLoad: cells.reduce((s, c) => s + (c.pred_pressure || 0), 0),
      hotspots: cells.filter((c) => c.klass === "chronic" || c.klass === "emerging").length,
      assigned: Object.keys(assignments || {}).length,
      openOrders: orderIds.length - resolvedOrders,
      resolvedOrders,
    };
  }, [data, assignments, orderStatus]);

  const shown = useMemo(() => (data ? selectHotspots(data.cells, "impact", 120) : []), [data]);
  const priorities = useMemo(
    () => (data ? [...data.cells].sort((a, b) => b.impact_score - a.impact_score).slice(0, 7) : []),
    [data]
  );

  if (loading || !data) {
    return (
      <div className="workspace section-gap">
        <Skeleton h={28} w="40%" /><div className="tiles">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={108} />)}</div>
        <Skeleton h={380} />
      </div>
    );
  }

  const kpis = buildKpis(role, data, derived);
  const r = ROLES[role] || ROLES.dispatcher;

  return (
    <div className="workspace section-gap">
      <div className="role-banner">
        <Icon name="user" size={18} style={{ color: "var(--accent)" }} />
        <span>Viewing as <b>{r.label}</b> - {r.blurb}. Switch role in the top bar.</span>
      </div>

      <div className="tiles">
        {kpis.map((k) => <StatTile key={k.label} {...k} />)}
      </div>

      <div className="grid-2">
        <Card title="Impact map" sub="Top 120 zones by traffic impact"
          action={<Link className="btn ghost sm" href="/map">Open map <Icon name="arrow" size={14} /></Link>}>
          <div className="ov-map">
            <MapView shown={shown} metric="impact" selected={selected} onSelect={setSelected} />
          </div>
        </Card>

        <Card title="Today's priorities" sub="Highest-impact zones to action first"
          action={<Link className="btn ghost sm" href="/deployment">Deploy <Icon name="arrow" size={14} /></Link>}>
          <div className="ov-priorities">
            {priorities.map((c, i) => (
              <div key={c.cell_id} className="ov-prow" onClick={() => setSelected(c)}>
                <span className="rk">{i + 1}</span>
                <span className="nm">{c.station || c.cell_id}</span>
                <span className="badge" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>{c.klass}</span>
                <span className="vv">{fmtInt(c.impact_score)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <div className="ov-alert">
          <Icon name="alert" className="ico" size={18} />
          <span>
            <b style={{ color: "var(--text)" }}>Evening blind spot:</b> only 0.2% of enforcement happens 17–22h,
            yet congestion peaks then. The deployment plan reserves a unit to probe it - review it in{" "}
            <Link href="/deployment" style={{ color: "var(--accent)" }}>Deployment</Link>.
          </span>
        </div>
      </Card>

      <Drawer open={!!selected} title={selected?.station || selected?.cell_id}
        sub={selected ? `${fmtInt(selected.count)} violations` : ""} onClose={() => setSelected(null)}>
        <CellInspector cell={selected} />
      </Drawer>
    </div>
  );
}
