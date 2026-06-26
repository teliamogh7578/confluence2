"use client";
import DeckGL from "@deck.gl/react";
import { ScatterplotLayer } from "@deck.gl/layers";
import { Map } from "react-map-gl/maplibre";

const INITIAL = { longitude: 77.595, latitude: 12.975, zoom: 10.7, pitch: 0, bearing: 0 };
const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

// Categorical palettes (warm-editorial, consistent with the console theme).
export const INTERVENTION_COLOR = {
  "Paid on-street parking (Area Parking Plan)": [242, 193, 78],
  "Clear & enforce no-parking (arterial)": [143, 29, 29],
  "Designated bays + markings": [224, 145, 63],
  "Resident parking permit scheme": [92, 150, 146],
  "Loading/unloading bay (time-windowed)": [196, 86, 47],
  "Bollards / footpath protection": [150, 104, 178],
  "Time-restricted / no-parking zone (school hrs)": [104, 142, 196],
};
export const ROADGROUP_COLOR = {
  arterial: [143, 29, 29], collector: [196, 86, 47], local: [242, 193, 78],
  residential: [92, 150, 146], service: [140, 130, 115],
};
export const LANDUSE_COLOR = {
  market: [196, 86, 47], retail: [242, 193, 78], education: [104, 142, 196],
  residential: [92, 150, 146], local_commercial: [224, 145, 63], collector_commercial: [210, 142, 70],
  arterial_corridor: [143, 29, 29], industrial: [150, 104, 178], religious: [165, 150, 128],
  transit: [120, 162, 170], hospital: [184, 92, 92],
};
const DEFAULT_COLOR = [140, 130, 115];

function ramp(t) {
  t = Math.max(0, Math.min(1, t));
  const stops = [[242, 193, 78], [232, 136, 58], [214, 69, 47], [143, 29, 29]];
  const x = t * (stops.length - 1), i = Math.floor(x), f = x - i;
  const a = stops[i], b = stops[Math.min(i + 1, stops.length - 1)];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}

function colorFor(lens, c, maxRev) {
  if (lens === "intervention") return INTERVENTION_COLOR[c.intervention] || DEFAULT_COLOR;
  if (lens === "road") return ROADGROUP_COLOR[c.road_group] || DEFAULT_COLOR;
  if (lens === "land_use") return LANDUSE_COLOR[c.land_use] || DEFAULT_COLOR;
  if (lens === "revenue") return c.revenue ? ramp(Math.sqrt(c.revenue / (maxRev || 1))) : DEFAULT_COLOR;
  return DEFAULT_COLOR;
}

export default function CurbMap({ cells, lens, selected, onSelect }) {
  const maxRev = Math.max(...cells.map((c) => c.revenue || 0), 1);
  const maxImp = Math.max(...cells.map((c) => c.impact_score || 0), 1);
  const norm = (d) => Math.sqrt((d.impact_score || 0) / maxImp);
  const selId = selected ? selected.cell_id : null;

  const dots = new ScatterplotLayer({
    id: "curb",
    data: cells,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: (d) => 60 + 260 * norm(d),
    radiusUnits: "meters", radiusMinPixels: 4, radiusMaxPixels: 28,
    getFillColor: (d) => [...colorFor(lens, d, maxRev), d.cell_id === selId ? 255 : 205],
    getLineColor: (d) => (d.cell_id === selId ? [247, 240, 230, 255] : [12, 11, 10, 130]),
    getLineWidth: (d) => (d.cell_id === selId ? 3 : 1),
    lineWidthUnits: "pixels", lineWidthMinPixels: 1, stroked: true,
    pickable: true, autoHighlight: true, highlightColor: [247, 240, 230, 70],
    onClick: (info) => onSelect && onSelect(info.object || null),
    updateTriggers: {
      getFillColor: [lens, selId, cells], getRadius: [cells],
      getLineColor: [selId], getLineWidth: [selId],
    },
  });

  const layers = [dots];
  if (selected) {
    layers.push(new ScatterplotLayer({
      id: "sel-ring", data: [selected], getPosition: (d) => [d.lng, d.lat],
      getRadius: (d) => 90 + 300 * norm(d), radiusUnits: "meters", radiusMinPixels: 12,
      getFillColor: [0, 0, 0, 0], getLineColor: [247, 240, 230, 235], getLineWidth: 2.5,
      lineWidthUnits: "pixels", stroked: true, pickable: false,
      updateTriggers: { getRadius: [selId] },
    }));
  }

  const getTooltip = ({ object }) =>
    object && {
      html: `<div class="mtt"><div class="mtt-h"><b>${object.road || object.cell_id}</b>
        <span class="mtt-pill ${object.parking_allowed ? "emerging" : "chronic"}">${object.road_class || object.road_group || ""}</span></div>
        <div class="mtt-row"><span>Land use</span><b>${object.land_use || "-"}</b></div>
        ${object.intervention ? `<div class="mtt-row"><span>Fix</span><b>${object.intervention.split(" (")[0]}</b></div>` : ""}
        ${object.revenue ? `<div class="mtt-row"><span>Revenue/yr</span><b>₹${Math.round(object.revenue).toLocaleString("en-IN")}</b></div>` : ""}
        <div class="mtt-foot">Click to inspect &rarr;</div></div>`,
      style: { background: "transparent", padding: "0", boxShadow: "none", border: "none" },
    };

  return (
    <DeckGL initialViewState={INITIAL} controller={true} layers={layers} getTooltip={getTooltip}
      getCursor={({ isHovering }) => (isHovering ? "pointer" : "grab")} style={{ position: "absolute", inset: 0 }}>
      <Map mapStyle={STYLE} reuseMaps />
    </DeckGL>
  );
}
