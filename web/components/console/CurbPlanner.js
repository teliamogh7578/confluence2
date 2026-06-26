"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt } from "../../lib/analytics";
import { WsHeader } from "../shell/Workspace";
import { Seg, Badge, Icon, Skeleton } from "../ui";
import { INTERVENTION_COLOR, ROADGROUP_COLOR, LANDUSE_COLOR } from "../CurbMap";

const CurbMap = dynamic(() => import("../CurbMap"), { ssr: false });

const rupee = (n) => (n == null ? "-" : "₹" + Math.round(n).toLocaleString("en-IN"));
const rgb = (a) => `rgb(${a[0]},${a[1]},${a[2]})`;

const LENS = [
  { value: "intervention", label: "Fix" },
  { value: "revenue", label: "Revenue" },
  { value: "road", label: "Road class" },
  { value: "land_use", label: "Land use" },
];

export function CurbPlanner() {
  const { data, loading } = useConsole();
  const [lens, setLens] = useState("intervention");
  const [sel, setSel] = useState(null);

  // Merge REAL data on cell_id: geo grounding + supply diagnosis + pricing + base coords.
  const curbCells = useMemo(() => {
    if (!data?.geo?.context) return [];
    const geo = data.geo.context;
    const cellById = Object.fromEntries((data.cells || []).map((c) => [c.cell_id, c]));
    const sup = Object.fromEntries((data.supply?.plan || []).map((r) => [r.cell_id, r]));
    const pri = Object.fromEntries((data.pricing?.plan || []).map((r) => [r.cell_id, r]));
    return Object.keys(geo).map((id) => {
      const g = geo[id], base = cellById[id] || {}, s = sup[id], p = pri[id];
      return {
        cell_id: id, lat: base.lat, lng: base.lng,
        impact_score: base.impact_score || 0, count: base.count || 0, klass: base.klass,
        road: g.road, road_class: g.road_class, road_group: g.road_group,
        land_use: g.land_use, parking_allowed: g.parking_allowed,
        intervention: s?.intervention, intervention_cost: s?.intervention_cost,
        root_cause: s?.root_cause, evidence: s?.evidence, archetype_corrected: s?.archetype_corrected,
        revenue: p?.revenue_potential_year, price: p?.recommended_price_per_hr,
        events_day: p?.est_events_per_day, vehicle_class: p?.vehicle_class,
      };
    }).filter((c) => c.lat && c.lng);
  }, [data]);

  if (loading || !data || !data.geo) return <div className="workspace"><Skeleton h={460} /></div>;

  const stats = {
    grounded: curbCells.length,
    arterial: curbCells.filter((c) => !c.parking_allowed).length,
    priceable: curbCells.filter((c) => c.revenue).length,
    revenue: curbCells.reduce((s, c) => s + (c.revenue || 0), 0),
  };

  const legend = (() => {
    if (lens === "intervention") return Object.entries(INTERVENTION_COLOR).map(([k, v]) => ({ label: k.split(" (")[0], color: v }));
    if (lens === "road") return Object.entries(ROADGROUP_COLOR).map(([k, v]) => ({ label: k, color: v }));
    if (lens === "land_use") return Object.entries(LANDUSE_COLOR).slice(0, 8).map(([k, v]) => ({ label: k, color: v }));
    return [{ label: "low", color: [242, 193, 78] }, { label: "high revenue", color: [143, 29, 29] }];
  })();

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Curb planner" title="Curb plan — live map"
        sub="Every chronic & high-demand spot, grounded on the real Bengaluru map (OSM). Switch the lens, then click a hotspot to load its full diagnosis — what's actually there, the structural fix or the pricing case." />

      <div className="curblab">
        <div className="curb-mapwrap">
          <div className="curb-lenses">
            <Seg ariaLabel="Map lens" value={lens} onChange={(v) => setLens(v)} options={LENS} />
          </div>
          <div className="curb-map"><CurbMap cells={curbCells} lens={lens} selected={sel} onSelect={setSel} /></div>
          <div className="curb-legend">
            {legend.map((l) => (
              <span key={l.label} className="lg"><span className="sw" style={{ background: rgb(l.color) }} />{l.label}</span>
            ))}
          </div>
          <div className="curb-mini">
            <div className="mm"><div className="v">{fmtInt(stats.grounded)}</div><div className="k">grounded spots</div></div>
            <div className="mm"><div className="v">{fmtInt(stats.arterial)}</div><div className="k">on arterials</div></div>
            <div className="mm"><div className="v">{fmtInt(stats.priceable)}</div><div className="k">priceable</div></div>
            <div className="mm"><div className="v">{rupee(stats.revenue)}</div><div className="k">/yr potential</div></div>
          </div>
        </div>

        <aside className={`curb-panel ${sel ? "filled" : ""}`}>
          {!sel ? (
            <div className="curb-empty">
              <Icon name="pin" size={26} />
              <div className="e-title">Click a hotspot</div>
              <p>Pick any dot on the map to see what the street actually is and what to do about it.</p>
            </div>
          ) : (
            <div className="curb-detail" key={sel.cell_id}>
              <div className="cd-head">
                <div className="cd-road">{sel.road || sel.cell_id}</div>
                <div className="cd-sub">
                  <Badge status={sel.parking_allowed ? "emerging" : "danger"}>{sel.road_class || sel.road_group}</Badge>
                  <span className="muted">{sel.land_use}</span>
                  {sel.archetype_corrected && <Badge status="assigned">map-corrected</Badge>}
                </div>
              </div>

              <div className="cd-metrics">
                <div className="cd-m accent"><div className="v">{fmtInt(sel.impact_score)}</div><div className="k">impact</div></div>
                <div className="cd-m"><div className="v">{fmtInt(sel.count)}</div><div className="k">violations</div></div>
                {sel.klass && <div className="cd-m"><div className="v" style={{ textTransform: "capitalize" }}>{sel.klass}</div><div className="k">class</div></div>}
              </div>

              {sel.intervention && (
                <div className="cd-card fix">
                  <div className="cd-k"><Icon name="wrench" size={14} /> Structural fix</div>
                  <div className="cd-title">{sel.intervention}</div>
                  <div className="cd-cost">Est. cost: {sel.intervention_cost} <span className="muted">(assumption)</span></div>
                  <p className="cd-root">{sel.root_cause}</p>
                  {sel.evidence && <ul className="cd-evi">{sel.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>}
                </div>
              )}

              {sel.revenue ? (
                <div className="cd-card rev">
                  <div className="cd-k"><Icon name="rupee" size={14} /> Pricing opportunity</div>
                  <div className="cd-revrow">
                    <div><div className="rv">{rupee(sel.revenue)}</div><div className="rk">/yr potential (est.)</div></div>
                    <div><div className="rv">{rupee(sel.price)}<span className="u">/hr</span></div><div className="rk">recommended ({sel.vehicle_class})</div></div>
                  </div>
                  <div className="muted" style={{ fontSize: "var(--t-xs)" }}>~{sel.events_day} parking events/day · floor estimate, enforcement-undercounted</div>
                </div>
              ) : (
                <div className="cd-note muted">Not a pricing candidate ({sel.parking_allowed ? "non-commercial" : "arterial — clear & enforce, no paid parking"}).</div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
