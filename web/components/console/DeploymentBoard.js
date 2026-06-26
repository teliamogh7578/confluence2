"use client";
import { useMemo } from "react";
import dynamic from "next/dynamic";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct } from "../../lib/analytics";
import { downloadCSV } from "../../lib/actions";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Button, Select, Drawer, Icon, Skeleton, useToast } from "../ui";
import { CellInspector } from "./CellInspector";

const RouteMap = dynamic(() => import("../RouteMap"), { ssr: false });

const TEAMS = ["Team Alpha", "Team Bravo", "Team Charlie", "Team Delta", "Team Echo", "Team Foxtrot"];

export function DeploymentBoard() {
  const { data, loading, assignments, assignUnit, clearAssignment, selected, setSelected } = useConsole();
  const { push } = useToast();

  const cellById = useMemo(() => Object.fromEntries((data?.cells || []).map((c) => [c.cell_id, c])), [data]);
  if (loading || !data) return <div className="workspace"><Skeleton h={400} /></div>;

  const plan = data.deploy?.plan || [];
  const s = data.deploy?.summary || {};
  const route = data.route;
  const assignedCount = plan.filter((u) => assignments[u.unit]).length;

  const exportSheet = () => {
    downloadCSV("parkalore-dispatch-sheet.csv", plan, [
      { label: "Unit", value: (u) => u.unit },
      { label: "Shift", value: (u) => u.daypart },
      { label: "Zone", value: (u) => u.station || u.cell_id },
      { label: "Cell", value: (u) => u.cell_id },
      { label: "Class", value: (u) => u.klass },
      { label: "Forecast violations", value: (u) => u.expected_violations },
      { label: "Expected impact", value: (u) => u.expected_impact },
      { label: "Assigned team", value: (u) => assignments[u.unit] || "Unassigned" },
    ]);
    push("Dispatch sheet exported", { sub: "astram-dispatch-sheet.csv", tone: "ok" });
  };

  const onAssign = (unit, team) => {
    if (!team) { clearAssignment(unit); return; }
    assignUnit(unit, team);
    push(`Unit #${unit} → ${team}`, { tone: "ok" });
  };

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Deployment" title="Tow-truck deployment plan"
        sub="Tomorrow's K=10 fleet order, ranked by traffic impact - one unit per zone, with a unit reserved to probe the evening blind spot."
        actions={<Button variant="primary" icon="download" onClick={exportSheet}>Export dispatch sheet</Button>} />

      <div className="tiles">
        <StatTile label="Tow units placed" value={data.deploy?.k ?? plan.length} sub="the live fleet" accent icon="truck" />
        <StatTile label="City impact captured" value={fmtPct(s.impact_captured_share, 0)} sub={`${s.cells_covered} distinct zones`} accent icon="spark" />
        <StatTile label="Evening probes" value={s.daypart_mix?.["Evening-peak"] || 0} sub="into the 0.2% blind spot" icon="clock" />
        <StatTile label="Assigned" value={`${assignedCount}/${plan.length}`} sub="units crewed for dispatch" icon="check" />
      </div>

      <Card title="Shift mix" sub="How the fleet spreads across the day">
        <div className="wrap-gap">
          {Object.entries(s.daypart_mix || {}).map(([d, n]) => (
            <span key={d} className="badge" style={{ background: "var(--surface-2)", color: "var(--text-2)" }}>{d} · {n}</span>
          ))}
        </div>
      </Card>

      {route && route.stops?.length > 0 && (
        <Card title="Dispatch route" sub="Shortest fleet path through the planned zones, sequenced highest-impact first.">
          <div className="route-stats">
            <div className="rs"><div className="v mono">{route.total_km}<span className="u"> km</span></div><div className="k">total distance</div></div>
            <div className="rs"><div className="v mono">~{route.est_minutes}<span className="u"> min</span></div><div className="k">est. drive @ {route.avg_kmh} km/h</div></div>
            <div className="rs"><div className="v mono">{route.stops.length}</div><div className="k">stops</div></div>
          </div>
          <div className="route-map">
            <RouteMap stops={route.stops} />
          </div>
          <ol className="route-seq">
            {route.stops.map((st) => (
              <li key={st.order} className={st.daypart === "Evening-peak" ? "evening" : ""}
                onClick={() => { const c = cellById[st.cell_id]; if (c) setSelected(c); }} title="Inspect zone">
                <span className="ord">{st.order}</span>
                <span className="zn">{st.station || st.cell_id}</span>
                <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text-2)" }}>{st.daypart}</span>
                <span className="grow" />
                <span className="leg mono">{st.leg_km > 0 ? `+${st.leg_km} km` : "start"}</span>
                <span className="cum mono">{st.cum_km} km</span>
              </li>
            ))}
          </ol>
          <p className="muted" style={{ fontSize: "var(--t-xs)", lineHeight: 1.6, marginTop: 8 }}>{route.note}</p>
        </Card>
      )}

      <div className="deploy-grid">
        {plan.map((u) => {
          const cell = cellById[u.cell_id];
          const team = assignments[u.unit];
          return (
            <div key={u.unit} className={`deploy-card ${team ? "assigned" : ""}`}>
              <div className="dh">
                <span className="unitno">#{u.unit}</span>
                <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text-2)" }}>{u.daypart}</span>
                <span className="grow" style={{ flex: 1 }} />
                <Badge status={u.klass === "chronic" ? "assigned" : u.klass === "emerging" ? "danger" : "open"}>{u.klass}</Badge>
              </div>
              <div>
                <div className="zone" onClick={() => cell && setSelected(cell)} title="Inspect zone">{u.station || u.cell_id}</div>
                <div className="cellid">{u.cell_id}</div>
              </div>
              <div className="dm">
                <div><div className="v" style={{ color: "var(--accent)" }}>{fmtInt(u.expected_impact)}</div><div className="k">exp. impact</div></div>
                <div><div className="v">{fmtInt(u.expected_violations)}</div><div className="k">forecast viol.</div></div>
              </div>
              <div className="assign">
                {team ? <Icon name="check" size={15} style={{ color: "var(--ok)" }} /> : <Icon name="truck" size={15} style={{ color: "var(--muted)" }} />}
                <Select ariaLabel={`Assign unit ${u.unit}`} value={team || ""} onChange={(v) => onAssign(u.unit, v)}
                  options={[{ value: "", label: "Unassigned" }, ...TEAMS.map((t) => ({ value: t, label: t }))]} />
              </div>
            </div>
          );
        })}
      </div>

      <Drawer open={!!selected} title={selected?.station || selected?.cell_id}
        sub={selected ? `${fmtInt(selected.count)} violations` : ""} onClose={() => setSelected(null)}>
        <CellInspector cell={selected} />
      </Drawer>
    </div>
  );
}
