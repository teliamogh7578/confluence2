"use client";
import { useMemo, useState } from "react";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct } from "../../lib/analytics";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Seg, Select, DataTable, Drawer, Icon, Skeleton, useToast } from "../ui";
import { CellInspector } from "./CellInspector";

const STATUSES = ["open", "assigned", "resolved"];
const ASSIGNEES = ["DULT", "Enforcement Cell", "Ward Office", "Tow Team"];

export function WorkOrders() {
  const { data, loading, orderStatus, setOrderStatus, selected, setSelected } = useConsole();
  const { push } = useToast();
  const [door, setDoor] = useState("structural");

  const cellById = useMemo(() => Object.fromEntries((data?.cells || []).map((c) => [c.cell_id, c])), [data]);
  if (loading || !data) return <div className="workspace"><Skeleton h={400} /></div>;

  const doors = {
    structural: { label: "Structural → DULT", rows: data.structural || [], metricKey: "count", metricLabel: "Violations" },
    enforcement: { label: "Enforcement", rows: data.enforcement || [], metricKey: "impact_score", metricLabel: "Impact" },
    waste: { label: "Operational waste", rows: data.waste || [], metricKey: "reject_rate", metricLabel: "Reject", isPct: true },
  };

  // counts across all doors
  const allIds = [...doors.structural.rows, ...doors.enforcement.rows].map((r) => r.cell_id);
  const statusOf = (id) => orderStatus?.[id]?.status || "open";
  const counts = { open: 0, assigned: 0, resolved: 0 };
  allIds.forEach((id) => { counts[statusOf(id)] = (counts[statusOf(id)] || 0) + 1; });

  const cur = doors[door];
  const fmtMetric = (r) => (cur.isPct ? fmtPct(r[cur.metricKey], 0) : fmtInt(r[cur.metricKey]));

  const changeStatus = (id, status) => { setOrderStatus(id, status); push(`Marked ${status}`, { tone: status === "resolved" ? "ok" : undefined }); };
  const changeAssignee = (id, who) => setOrderStatus(id, statusOf(id), who);

  const stop = (e) => e.stopPropagation();
  const columns = [
    { key: "rk", label: "#", num: true, render: (_, i) => <span className="rk">{i + 1}</span> },
    { key: "station", label: "Zone", render: (r) => (
        <span className="zone" style={{ color: "var(--text)", fontWeight: 500, cursor: "pointer" }}
          onClick={(e) => { stop(e); setSelected(cellById[r.cell_id] || r); }}>{r.station || r.cell_id}</span>
      ) },
    { key: "recommend", label: "Recommended action", render: (r) =>
        <span className="muted">{r.recommend || (door === "waste" ? "Process fix / re-train officers" : "Active enforcement")}</span> },
    { key: cur.metricKey, label: cur.metricLabel, num: true, sortable: true, render: (r) => <span className="strong mono">{fmtMetric(r)}</span> },
    { key: "status", label: "Status", render: (r) => {
        const st = statusOf(r.cell_id);
        return (
          <span onClick={stop} className="row" style={{ gap: 8 }}>
            <Badge status={st}>{st}</Badge>
            <Select ariaLabel="Status" value={st} onChange={(v) => changeStatus(r.cell_id, v)}
              options={STATUSES.map((s) => ({ value: s, label: s }))} />
          </span>
        );
      } },
    { key: "assignee", label: "Assignee", render: (r) => (
        <span onClick={stop}>
          <Select ariaLabel="Assignee" value={orderStatus?.[r.cell_id]?.assignee || ""} onChange={(v) => changeAssignee(r.cell_id, v)}
            options={[{ value: "", label: "Unassigned" }, ...ASSIGNEES.map((a) => ({ value: a, label: a }))]} />
        </span>
      ) },
  ];

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Work orders" title="Triage queues"
        sub="Three operational doors: chronic zones to DULT for a structural fix, emerging zones to enforcement, and high-reject clusters to process repair." />

      <div className="tiles">
        <StatTile label="Open" value={fmtInt(counts.open)} sub="awaiting action" accent icon="orders" />
        <StatTile label="Assigned" value={fmtInt(counts.assigned)} sub="in progress" icon="truck" />
        <StatTile label="Resolved" value={fmtInt(counts.resolved)} sub="closed out" icon="check" />
        <StatTile label="Total tickets" value={fmtInt(allIds.length)} sub="structural + enforcement" icon="spark" />
      </div>

      <Card>
        <div className="wl-toolbar">
          <Seg ariaLabel="Door" value={door} onChange={setDoor}
            options={Object.entries(doors).map(([k, v]) => ({ value: k, label: `${v.label} (${v.rows.length})` }))} />
        </div>
        <DataTable columns={columns} rows={cur.rows} rowKey={(r) => r.cell_id}
          initialSort={{ key: cur.metricKey, dir: "desc" }}
          empty={<div className="empty"><Icon name="orders" size={24} /><div className="e-title">No tickets in this door</div></div>} />
      </Card>

      <Drawer open={!!selected} title={selected?.station || selected?.cell_id}
        sub={selected ? `${fmtInt(selected.count)} violations` : ""} onClose={() => setSelected(null)}>
        <CellInspector cell={selected} />
      </Drawer>
    </div>
  );
}
