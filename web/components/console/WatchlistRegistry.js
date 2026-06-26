"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useConsole } from "../../context/ConsoleProvider";
import { fmtInt, fmtPct } from "../../lib/analytics";
import { downloadCSV } from "../../lib/actions";
import { WsHeader } from "../shell/Workspace";
import { StatTile, Card, Badge, Button, Seg, SearchInput, DataTable, Drawer, Icon, Skeleton, useToast } from "../ui";

const MapView = dynamic(() => import("../MapView"), { ssr: false });

export function WatchlistRegistry() {
  const { data, loading, flags, toggleFlag } = useConsole();
  const { push } = useToast();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [plate, setPlate] = useState(null);

  const list = data?.offenders?.watchlist || [];
  const s = data?.offenders?.summary || {};

  const rows = useMemo(() => {
    let r = list;
    if (kind !== "all") r = r.filter((x) => x.kind === kind);
    if (flaggedOnly) r = r.filter((x) => flags[x.plate_hash]);
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter((x) => x.plate_hash.includes(q) || (x.station || "").toLowerCase().includes(q));
    }
    return r;
  }, [list, kind, flaggedOnly, search, flags]);

  if (loading || !data) return <div className="workspace"><Skeleton h={400} /></div>;

  const columns = [
    { key: "rk", label: "#", num: true, render: (_, i) => <span className="rk">{i + 1}</span> },
    { key: "plate_hash", label: "Plate", render: (r) => (
        <span className="kindtag">{flags[r.plate_hash] && <Icon name="flag" size={13} style={{ color: "var(--warn)" }} />}<span className="mono">{r.plate_hash}</span></span>
      ) },
    { key: "kind", label: "Type", sortable: true, render: (r) => <Badge status={r.kind === "resident" ? "assigned" : "danger"}>{r.kind}</Badge> },
    { key: "count", label: "Bookings", num: true, sortable: true, render: (r) => <b className="mono">{r.count}</b> },
    { key: "n_cells", label: "Zones", num: true, sortable: true, render: (r) => <span className="mono">{r.n_cells}</span> },
    { key: "spread_m", label: "Spread", num: true, sortable: true, render: (r) => <span className="mono">{r.spread_m} m</span> },
    { key: "station", label: "Home area", render: (r) => r.station || "-" },
    { key: "impact", label: "Impact", num: true, sortable: true, render: (r) => <span className="strong mono">{fmtInt(r.impact)}</span> },
  ];

  const exportList = () => {
    downloadCSV("parkalore-watchlist.csv", rows, [
      { label: "Plate (hashed)", value: (r) => r.plate_hash },
      { label: "Type", value: (r) => r.kind },
      { label: "Bookings", value: (r) => r.count },
      { label: "Zones", value: (r) => r.n_cells },
      { label: "Spread (m)", value: (r) => r.spread_m },
      { label: "Home area", value: (r) => r.station || "" },
      { label: "Impact", value: (r) => r.impact },
      { label: "Flagged", value: (r) => (flags[r.plate_hash] ? "yes" : "no") },
    ]);
    push("Watchlist exported", { sub: "astram-watchlist.csv", tone: "ok" });
  };

  return (
    <div className="workspace section-gap">
      <WsHeader eyebrow="Watchlist" title="Repeat-offender watchlist"
        sub="15% of plates drive a third of all violations. Two-thirds re-offend within 300 m (resident → a place to fix); the rest roam (a plate to escalate)."
        actions={<Button icon="download" onClick={exportList}>Export</Button>} />

      <div className="tiles">
        <StatTile label="Repeat plates" value={fmtInt(s.n_repeat)} sub={`${fmtPct(s.repeat_plate_share)} of all plates`} accent icon="watch" />
        <StatTile label="Share of all violations" value={fmtPct(s.repeat_volume_share)} sub="from repeat offenders" accent icon="spark" />
        <StatTile label="Resident (fixed-location)" value={fmtPct(s.resident_share, 0)} sub={`re-offend within ${s.radius_m} m`} icon="pin" />
        <StatTile label="Worst single plate" value={s.worst_count} sub="bookings on one vehicle" icon="alert" />
      </div>

      <Card>
        <div className="wl-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search plate hash or area…" style={{ minWidth: 220 }} />
          <Seg ariaLabel="Kind" value={kind} onChange={setKind}
            options={[{ value: "all", label: "All" }, { value: "resident", label: "Resident" }, { value: "roaming", label: "Roaming" }]} />
          <Button variant={flaggedOnly ? "primary" : "default"} size="sm" icon="flag" onClick={() => setFlaggedOnly((f) => !f)}>
            Flagged{flaggedOnly ? " only" : ""}
          </Button>
          <span className="grow" />
          <span className="muted" style={{ fontSize: "var(--t-sm)" }}>{rows.length} of {list.length}</span>
        </div>
        <DataTable columns={columns} rows={rows} onRowClick={setPlate} rowKey={(r) => r.plate_hash}
          initialSort={{ key: "impact", dir: "desc" }}
          empty={<div className="empty"><Icon name="watch" size={24} /><div className="e-title">No plates match</div></div>} />
      </Card>

      <Drawer open={!!plate} title={plate?.plate_hash} sub={plate ? `${plate.kind} offender · ${plate.count} bookings` : ""}
        onClose={() => setPlate(null)}
        footer={plate && (
          <div className="wrap-gap">
            <Button variant={flags[plate.plate_hash] ? "default" : "primary"} icon="flag"
              onClick={() => { toggleFlag(plate.plate_hash); push(flags[plate.plate_hash] ? "Flag removed" : "Flagged for ANPR", { tone: "ok" }); }}>
              {flags[plate.plate_hash] ? "Remove flag" : "Flag for ANPR"}
            </Button>
            <Button icon="external" onClick={() => push("Escalation queued", { sub: "Sent to enforcement review", tone: "ok" })}>Escalate</Button>
          </div>
        )}>
        {plate && <PlateProfile plate={plate} />}
      </Drawer>
    </div>
  );
}

function PlateProfile({ plate }) {
  const pseudo = [{ cell_id: plate.plate_hash, lat: plate.home_lat, lng: plate.home_lng,
    count: plate.count, impact_score: plate.impact, pred_pressure: 0, klass: plate.kind === "resident" ? "chronic" : "emerging", station: plate.station }];
  return (
    <div>
      <div className="wrap-gap" style={{ marginBottom: "var(--s-3)" }}>
        <Badge status={plate.kind === "resident" ? "assigned" : "danger"}>{plate.kind}</Badge>
        <span className="muted" style={{ fontSize: "var(--t-xs)" }}>home area: {plate.station || "-"}</span>
      </div>
      <div style={{ height: 190, borderRadius: "var(--radius-sm)", overflow: "hidden", border: "1px solid var(--line)", position: "relative" }}>
        <MapView shown={pseudo} metric="impact" selected={null} onSelect={() => {}} />
      </div>
      <div className="profile-stats">
        <div className="ps"><div className="v mono">{plate.count}</div><div className="k">total bookings</div></div>
        <div className="ps"><div className="v mono">{plate.n_cells}</div><div className="k">distinct zones</div></div>
        <div className="ps"><div className="v mono">{plate.spread_m} m</div><div className="k">spatial spread</div></div>
        <div className="ps"><div className="v mono">{fmtPct(plate.resident_share, 0)}</div><div className="k">bookings within 300 m</div></div>
      </div>
      <p className="muted" style={{ fontSize: "var(--t-sm)", lineHeight: 1.6 }}>
        {plate.kind === "resident"
          ? "Fixed-location offender - re-offends in the same spot. Enforcement alone won't clear it; refer the address-cluster for a structural / permit fix."
          : "Mobile offender working many spots - place-based fixes miss them. Escalate by plate: cumulative fines and an ANPR watchlist."}
      </p>
    </div>
  );
}
