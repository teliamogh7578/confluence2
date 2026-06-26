"use client";
import DeckGL from "@deck.gl/react";
import { ScatterplotLayer } from "@deck.gl/layers";
import { Map } from "react-map-gl/maplibre";
import { METRIC_KEY } from "../lib/hotspots";

const INITIAL = { longitude: 77.595, latitude: 12.972, zoom: 11, pitch: 0, bearing: 0 };
const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

// Warm sequential heat ramp - low = gold, high = deep maroon. No green, no glow.
function ramp(t) {
  t = Math.max(0, Math.min(1, t));
  const stops = [[242, 193, 78], [232, 136, 58], [214, 69, 47], [143, 29, 29]];
  const x = t * (stops.length - 1), i = Math.floor(x), f = x - i;
  const a = stops[i], b = stops[Math.min(i + 1, stops.length - 1)];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export default function MapView({ shown, metric, selected, onSelect }) {
  const key = METRIC_KEY[metric] || "count";
  const max = Math.max(...shown.map((c) => c[key] || 0), 1);
  const norm = (d) => Math.sqrt((d[key] || 0) / max); // 0..1, sqrt keeps small cells visible
  const selId = selected ? selected.cell_id : null;

  // single crisp layer - solid dots, size encodes magnitude, colour encodes magnitude
  const dots = new ScatterplotLayer({
    id: "cells",
    data: shown,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: (d) => 45 + 250 * norm(d),
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 30,
    getFillColor: (d) => [...ramp(norm(d)), 215],
    getLineColor: (d) => (d.cell_id === selId ? [247, 240, 230, 255] : [12, 11, 10, 130]),
    getLineWidth: (d) => (d.cell_id === selId ? 3 : 1),
    lineWidthUnits: "pixels",
    lineWidthMinPixels: 1,
    stroked: true,
    pickable: true,
    autoHighlight: true,
    highlightColor: [247, 240, 230, 70],
    onClick: (info) => onSelect && onSelect(info.object || null),
    updateTriggers: {
      getRadius: [metric, shown],
      getFillColor: [metric, shown],
      getLineColor: [metric, selId],
      getLineWidth: [selId],
    },
  });

  const layers = [dots];

  if (selected) {
    layers.push(
      new ScatterplotLayer({
        id: "selected-ring",
        data: [selected],
        getPosition: (d) => [d.lng, d.lat],
        getRadius: (d) => 70 + 300 * norm(d),
        radiusUnits: "meters",
        radiusMinPixels: 11,
        getFillColor: [0, 0, 0, 0],
        getLineColor: [247, 240, 230, 235],
        getLineWidth: 2.5,
        lineWidthUnits: "pixels",
        stroked: true,
        pickable: false,
        updateTriggers: { getRadius: [metric, selId] },
      })
    );
  }

  const getTooltip = ({ object }) =>
    object && {
      html: `<div class="mtt">
        <div class="mtt-h"><b>${object.station || object.cell_id}</b>
          <span class="mtt-pill ${object.klass}">${object.klass}</span></div>
        <div class="mtt-row"><span>Violations</span><b>${(object.count || 0).toLocaleString()}</b></div>
        <div class="mtt-row"><span>Impact</span><b>${Math.round(object.impact_score || 0).toLocaleString()}</b></div>
        <div class="mtt-row"><span>Forecast / wk</span><b>${Math.round(object.pred_pressure || 0)}</b></div>
        <div class="mtt-row"><span>Action</span><b class="mtt-act ${object.klass}">${
          object.klass === "chronic" ? "Structural · DULT" : object.klass === "emerging" ? "Enforcement" : "Monitor"
        }</b></div>
        <div class="mtt-foot">Click to inspect &rarr;</div>
      </div>`,
      style: { background: "transparent", padding: "0", boxShadow: "none", border: "none" },
    };

  return (
    <DeckGL
      initialViewState={INITIAL}
      controller={true}
      layers={layers}
      getTooltip={getTooltip}
      getCursor={({ isHovering }) => (isHovering ? "pointer" : "grab")}
      style={{ position: "absolute", inset: 0 }}
    >
      <Map mapStyle={STYLE} reuseMaps />
    </DeckGL>
  );
}
