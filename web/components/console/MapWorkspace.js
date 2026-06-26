"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useConsole } from "../../context/ConsoleProvider";
import { selectHotspots } from "../../lib/hotspots";
import { selectionStats, fmtInt, fmtPct } from "../../lib/analytics";
import { Seg, Select, SearchInput, Drawer, Icon, Skeleton } from "../ui";
import { CellInspector } from "./CellInspector";

const MapView = dynamic(() => import("../MapView"), { ssr: false });

export function MapWorkspace() {
  const { data, loading, metric, setMetric, limit, setLimit, area, setArea, selected, setSelected } = useConsole();
  const [search, setSearch] = useState("");
  const cells = data?.cells || [];

  const areas = useMemo(() => {
    const m = {};
    cells.forEach((c) => { if (c.station) m[c.station] = true; });
    return [{ value: "all", label: "All areas" }, ...Object.keys(m).sort().map((s) => ({ value: s, label: s }))];
  }, [cells]);

  const pool = useMemo(() => {
    let p = cells;
    if (area && area !== "all") p = p.filter((c) => c.station === area);
    if (search.trim()) {
      const q = search.toLowerCase();
      p = p.filter((c) => (c.station || "").toLowerCase().includes(q) || c.cell_id.includes(q));
    }
    return p;
  }, [cells, area, search]);

  const shown = useMemo(() => selectHotspots(pool, metric, limit), [pool, metric, limit]);
  const stats = useMemo(() => (cells.length ? selectionStats(cells, shown) : null), [cells, shown]);

  if (loading || !data) return <div className="workspace"><Skeleton h={460} /></div>;

  return (
    <div className="mapws">
      <aside className="mapws-filters">
        <div className="fl-title"><Icon name="filter" size={18} /> Filters</div>

        <div className="field">
          <label>Rank by</label>
          <Seg ariaLabel="Metric" value={metric} onChange={setMetric}
            options={[{ value: "impact", label: "Impact" }, { value: "risk", label: "Risk" }, { value: "count", label: "Count" }]} />
        </div>

        <div className="field">
          <label>Top zones shown · <b style={{ color: "var(--text)" }}>{limit}</b></label>
          <input type="range" min="25" max="600" step="25" value={limit}
            onChange={(e) => setLimit(Number(e.target.value))} style={{ accentColor: "var(--accent)", width: "100%" }} />
        </div>

        <div className="field">
          <label>Area / police station</label>
          <Select value={area} onChange={setArea} options={areas} ariaLabel="Area filter" />
        </div>

        <div className="field">
          <label>Find a zone</label>
          <SearchInput value={search} onChange={setSearch} placeholder="Search station or cell…" />
        </div>

        {stats && (
          <div className="mapws-mini">
            <div className="mm"><div className="v">{stats.nZones}</div><div className="k">zones shown</div></div>
            <div className="mm"><div className="v">{fmtPct(stats.covPct)}</div><div className="k">of city violations</div></div>
            <div className="mm"><div className="v">{stats.chronic}</div><div className="k">chronic</div></div>
            <div className="mm"><div className="v">{stats.emerging}</div><div className="k">emerging</div></div>
          </div>
        )}
      </aside>

      <div className="mapws-canvas">
        <MapView shown={shown} metric={metric} selected={selected} onSelect={setSelected} />
        <div className="map-legend">
          <div>Coloured by <b style={{ color: "var(--text-2)" }}>{metric}</b></div>
          <div className="lbar" />
          <div>low → high · {shown.length} of {cells.length.toLocaleString()} zones · click to inspect</div>
        </div>
      </div>

      <Drawer open={!!selected} title={selected?.station || selected?.cell_id}
        sub={selected ? `${fmtInt(selected.count)} violations · forecast ${fmtInt(selected.pred_pressure)}/wk` : ""}
        onClose={() => setSelected(null)}>
        <CellInspector cell={selected} />
      </Drawer>
    </div>
  );
}
