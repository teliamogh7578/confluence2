"use client";
import DeckGL from "@deck.gl/react";
import { PathLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import { Map } from "react-map-gl/maplibre";

const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

// Fit a rough view to the stops' bounding box (the fleet route spans the city).
function fitView(stops) {
  const lats = stops.map((s) => s.lat), lngs = stops.map((s) => s.lng);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  const span = Math.max(latSpan, lngSpan);
  const zoom = span > 0.32 ? 9.3 : span > 0.16 ? 10.1 : span > 0.06 ? 11 : 12;
  return {
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    zoom, pitch: 0, bearing: 0,
  };
}

export default function RouteMap({ stops }) {
  if (!stops || !stops.length) return null;
  const path = stops.map((s) => [s.lng, s.lat]);
  const evening = (s) => s.daypart === "Evening-peak";

  const layers = [
    new PathLayer({
      id: "route-line", data: [{ path }], getPath: (d) => d.path,
      getColor: [224, 145, 63, 210], getWidth: 3, widthUnits: "pixels",
      capRounded: true, jointRounded: true,
    }),
    new ScatterplotLayer({
      id: "route-stops", data: stops, getPosition: (s) => [s.lng, s.lat],
      getRadius: 11, radiusUnits: "pixels", radiusMinPixels: 9,
      getFillColor: (s) => (evening(s) ? [143, 29, 29, 255] : [196, 86, 47, 255]),
      getLineColor: [247, 240, 230, 235], getLineWidth: 2, lineWidthUnits: "pixels",
      stroked: true, pickable: true,
    }),
    new TextLayer({
      id: "route-nums", data: stops, getPosition: (s) => [s.lng, s.lat],
      getText: (s) => String(s.order), getSize: 12,
      getColor: [247, 240, 230, 255], fontWeight: 700,
      characterSet: "0123456789", getTextAnchor: "middle", getAlignmentBaseline: "center",
    }),
  ];

  const getTooltip = ({ object }) =>
    object && {
      html: `<div class="mtt"><div class="mtt-h"><b>#${object.order} · ${object.station || object.cell_id}</b>
        <span class="mtt-pill ${object.klass}">${object.daypart}</span></div>
        <div class="mtt-row"><span>Leg</span><b>${object.leg_km} km</b></div>
        <div class="mtt-row"><span>Cumulative</span><b>${object.cum_km} km</b></div></div>`,
      style: { background: "transparent", padding: "0", boxShadow: "none", border: "none" },
    };

  return (
    <DeckGL initialViewState={fitView(stops)} controller={true} layers={layers}
      getTooltip={getTooltip} getCursor={({ isHovering }) => (isHovering ? "pointer" : "grab")}
      style={{ position: "absolute", inset: 0 }}>
      <Map mapStyle={STYLE} reuseMaps />
    </DeckGL>
  );
}
