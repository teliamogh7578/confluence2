// hotspots.js - decides WHICH cells get drawn on the map.
//
// The problem statement asks us to surface the hotspots worth *targeting*,
// not to dump all ~5,300 active cells on screen. This module is the single
// place that turns "every cell" into "the cells that matter".
//
// Each cell has (fields you can use here):
//   count          total violations over the whole period
//   impact_score   violations × severity × footprint  (proxy for traffic-flow impact)
//   pred_pressure  the model's forecast for next week
//   impact_rank    1 = highest impact   (precomputed in the pipeline)
//   risk_rank      1 = highest predicted risk
//   klass          "chronic" (persistent month-to-month) | "emerging" | "stable"
//   repeat_share   fraction of violations from repeat offenders
//
// metric : the lens the user picked - "impact" | "risk" | "count"
// limit  : max number of cells to show (the slider value)

export const METRIC_KEY = { impact: "impact_score", risk: "pred_pressure", count: "count" };

// Below this many violations over the whole period a cell is statistical noise
// (the median cell has ~10). Applied to the emerging tier only - never to the
// chronic core, which is a target regardless of raw volume.
const EMERGING_FLOOR = 10;

export function selectHotspots(cells, metric, limit) {
  const key = METRIC_KEY[metric] || "count";
  const byMetric = (a, b) => (b[key] || 0) - (a[key] || 0);

  // Two-tier targeting - the map IS the prioritised action list, mirroring
  // Parkalore's triage doors (and the Enforcement/Structural side-tabs):
  //
  //   chronic  → structural (DULT): persistent hotspot every month. Always
  //              shown - the 88-cell core that patrol-based enforcement keeps
  //              re-discovering instead of fixing.
  //   emerging → enforcement: a *rising* spot. This is the predictive answer
  //              to "reactive" - surface tomorrow's problem before it hardens
  //              into a chronic one. Noise-floored so 1→3 blips don't leak in.
  //   stable   → background: neither rising nor chronic → not a target. Hidden.
  //
  // Chronic come first so the structural core is always in-budget; the rest of
  // the slider's budget is filled with the highest-ranked emerging cells.
  const chronic = cells.filter((c) => c.klass === "chronic").sort(byMetric);
  const emerging = cells
    .filter((c) => c.klass === "emerging" && (c.count || 0) >= EMERGING_FLOOR)
    .sort(byMetric);

  return [...chronic, ...emerging].slice(0, limit);
}
