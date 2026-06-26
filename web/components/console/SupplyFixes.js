"use client";
import { useMemo, useState } from "react";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt } from "../../lib/analytics";
import { downloadCSV } from "../../lib/actions";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Button, DataTable, Drawer, Icon, Skeleton, useToast } from "../ui";

const roadBadge = (g) => (g === "arterial" ? "danger" : g === "collector" ? "open" : g === "residential" ? "assigned" : "info");

export function SupplyFixes() {
  const { data, loading } = useConsole();
  const { push } = useToast();
  const [pick, setPick] = useState(null);
  const [filter, setFilter] = useState("all");

  const sup = data?.supply;
  const rows = useMemo(() => {
    let r = sup?.plan || [];
    if (filter !== "all") r = r.filter((x) => x.intervention === filter);
    return r;
  }, [sup, filter]);

  if (loading || !data || !sup) return <div className="workspace"><Skeleton h={440} /></div>;

  const mix = sup.intervention_mix || {};
  const maxMix = Math.max(1, ...Object.values(mix));

  const exportAPP = () => {
    downloadCSV("parkalore-area-parking-plan-candidates.csv", sup.plan, [
      { label: "Rank", value: (r, i) => i + 1 },
      { label: "Road", value: (r) => r.road },
      { label: "Road class", value: (r) => r.road_class || "" },
      { label: "Land use", value: (r) => r.land_use },
      { label: "Police station", value: (r) => r.station || "" },
      { label: "Cell", value: (r) => r.cell_id },
      { label: "Violations", value: (r) => r.count },
      { label: "Recommended intervention", value: (r) => r.intervention },
      { label: "Est. cost band", value: (r) => r.intervention_cost },
      { label: "Root cause", value: (r) => r.root_cause },
      { label: "Confidence", value: (r) => r.confidence },
    ]);
    push("APP candidate sheet exported", { sub: "parkalore-area-parking-plan-candidates.csv", tone: "ok" });
  };

  const columns = [
    { key: "rk", label: "#", num: true, render: (_, i) => <span className="rk">{i + 1}</span> },
    { key: "road", label: "Road", render: (r) => (
        <span>{r.road}{r.archetype_corrected && <Icon name="check" size={12} style={{ color: "var(--accent)", marginLeft: 5 }} title="land use corrected by map" />}</span>) },
    { key: "road_group", label: "Class", render: (r) => <Badge status={roadBadge(r.road_group)}>{r.road_class || r.road_group}</Badge> },
    { key: "land_use", label: "Land use", render: (r) => <span className="muted">{r.land_use}</span> },
    { key: "count", label: "Violations", num: true, sortable: true, render: (r) => <span className="mono">{fmtInt(r.count)}</span> },
    { key: "intervention", label: "Recommended fix", render: (r) => <b>{r.intervention}</b> },
    { key: "intervention_cost", label: "Est. cost", render: (r) => <span className="mono muted">{r.intervention_cost}</span> },
  ];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Area Parking Plan" title="Structural fixes — supply diagnosis"
        sub="Chronic spots enforcement can't fix, diagnosed against the real Bengaluru map (OSM road class + land use). Each is a prioritised, evidence-backed Area Parking Plan candidate for DULT/GBA — the list Policy 2.0 has lacked since 2021."
        actions={<Button variant="primary" icon="download" onClick={exportAPP}>Export APP candidates</Button>} />

      <div className="tiles">
        <StatTile label="Chronic spots" value={fmtInt(sup.n_chronic)} sub="recur every month - structural" accent icon="wrench" />
        <StatTile label="On arterials" value={fmtInt(sup.n_on_arterial)} sub="parking barred - clear & enforce, no bay" accent icon="alert" />
        <StatTile label="Map corrections" value={fmtInt(sup.n_archetype_corrected)} sub="land use the timestamp proxy got wrong" icon="check" />
        <StatTile label="Intervention types" value={Object.keys(mix).length} sub="typed structural work-orders" icon="orders" />
      </div>

      <Card title="Curb-triage mix" sub="What the chronic spots actually need - not all the same fix">
        <div className="arch-rows">
          {Object.entries(mix).map(([k, n]) => (
            <div className="arch-row" key={k}>
              <span className="arch-name">{k}</span>
              <span className="arch-bar"><span style={{ width: `${(n / maxMix * 100).toFixed(0)}%` }} /></span>
              <span className="arch-n mono">{n}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="APP candidate list" sub="Click a road to see the diagnosis. Filter by intervention.">
        <div className="wl-toolbar">
          <span className={`chip ${filter === "all" ? "on" : ""}`} onClick={() => setFilter("all")}>All</span>
          {Object.keys(mix).map((k) => (
            <span key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{k.split(" ")[0]} <b>{mix[k]}</b></span>
          ))}
        </div>
        <DataTable columns={columns} rows={rows} onRowClick={setPick} rowKey={(r) => r.cell_id}
          empty={<div className="empty"><Icon name="wrench" size={22} /><div className="e-title">No candidates</div></div>} />
        <p className="muted" style={{ fontSize: "var(--t-xs)", lineHeight: 1.6, marginTop: 10 }}>{sup.note}</p>
      </Card>

      <Drawer open={!!pick} title={pick?.road} sub={pick ? `${pick.land_use} - ${pick.road_class || pick.road_group}` : ""}
        onClose={() => setPick(null)}
        footer={pick && <Button variant="primary" icon="download" onClick={exportAPP}>Add to APP sheet</Button>}>
        {pick && (
          <div>
            <div className="wrap-gap" style={{ marginBottom: "var(--s-3)" }}>
              <Badge status={roadBadge(pick.road_group)}>{pick.road_class || pick.road_group}</Badge>
              {pick.archetype_corrected && <Badge status="assigned">map-corrected</Badge>}
              <span className="muted mono" style={{ fontSize: "var(--t-xs)" }}>{pick.cell_id}</span>
            </div>
            <div className="insp-action assigned" style={{ marginBottom: "var(--s-4)" }}>
              <div className="k">Recommended intervention</div>
              <div className="an">{pick.intervention}</div>
              <div style={{ fontSize: "var(--t-sm)", color: "var(--text-2)" }}>Est. cost: {pick.intervention_cost} (assumption)</div>
            </div>
            <p style={{ fontSize: "var(--t-sm)", lineHeight: 1.6, color: "var(--text-2)" }}>{pick.root_cause}</p>
            <div className="insp-why">
              <h4>Evidence</h4>
              {pick.evidence.map((e, i) => (
                <div className="insp-reason" key={i}><div className="rt">{e}</div></div>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
