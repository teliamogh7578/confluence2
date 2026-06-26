"use client";
import { Badge, Button, Icon } from "../ui";
import { useToast } from "../ui";
import { useConsole } from "../../context/ConsoleProvider";
import { impactReasons, actionTier, ARCHETYPE } from "../../lib/explain";
import { fmtInt } from "../../lib/analytics";

const cap = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : s);

// Body content for the inspector drawer when a map/overview cell is selected.
export function CellInspector({ cell }) {
  const { orderStatus, setOrderStatus } = useConsole();
  const { push } = useToast();
  if (!cell) return null;

  const reasons = impactReasons(cell);
  const tier = actionTier(cell.klass);
  const existing = orderStatus?.[cell.cell_id];

  const createOrder = () => {
    setOrderStatus(cell.cell_id, "open");
    push("Work order created", { sub: `${cell.station || cell.cell_id} added to the queue`, tone: "ok" });
  };

  return (
    <div>
      <div className="wrap-gap" style={{ marginBottom: "var(--s-4)" }}>
        <Badge status={cell.klass === "chronic" ? "assigned" : cell.klass === "emerging" ? "danger" : "open"}>{cell.klass}</Badge>
        <span className="mono muted" style={{ fontSize: "var(--t-xs)" }}>{cell.cell_id}</span>
        <span className="muted" style={{ fontSize: "var(--t-xs)" }}>#{cell.impact_rank} by impact</span>
      </div>

      <div className="insp-metrics">
        <div className="insp-m accent"><div className="v">{fmtInt(cell.impact_score)}</div><div className="k">Impact score</div></div>
        <div className="insp-m"><div className="v">{fmtInt(cell.pred_pressure)}</div><div className="k">Forecast / wk</div></div>
        <div className="insp-m"><div className="v">{fmtInt(cell.count)}</div><div className="k">Violations</div></div>
      </div>

      <div style={{ fontSize: "var(--t-sm)", color: "var(--text-2)", background: "var(--surface-2)",
        border: "1px solid var(--line)", borderRadius: "var(--radius-sm)", padding: "11px 12px" }}>
        <span className="muted" style={{ fontSize: "var(--t-xs)", marginRight: 6 }}>Pattern</span>
        {ARCHETYPE[cell.archetype] || cell.archetype} Top vehicle: <b>{cap(cell.top_vehicle)}</b>.
      </div>

      <div className="insp-why">
        <h4>Why this zone scores high</h4>
        {reasons.map((r) => (
          <div className={`insp-reason ${r.strong ? "strong" : ""}`} key={r.label}>
            <div className="rl">{r.label}</div>
            <div className="rt">{r.text}</div>
          </div>
        ))}
      </div>

      <div className={`insp-action ${cell.klass}`}>
        <div className="k">Recommended action</div>
        <div className="an">{tier.name}</div>
        <div style={{ fontSize: "var(--t-sm)", color: "var(--text-2)" }}>{tier.note}</div>
      </div>

      <div style={{ marginTop: "var(--s-4)" }}>
        {existing ? (
          <Button variant="ghost" disabled icon="check">In work orders · {existing.status}</Button>
        ) : (
          <Button variant="primary" icon="orders" onClick={createOrder} style={{ width: "100%" }}>Create work order</Button>
        )}
      </div>
    </div>
  );
}
