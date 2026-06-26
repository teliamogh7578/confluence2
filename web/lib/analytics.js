// analytics.js - derive every metric / series / table from the loaded cells
// and the current selection, live. Nothing here is precomputed or static.

import { METRIC_KEY } from "./hotspots";

export const WEEKS = 22; // study period spans ~22 weeks

export const fmtInt = (n) => (n == null ? "-" : Math.round(n).toLocaleString());
export const fmtPct = (n, d = 1) => (n == null ? "-" : (n * 100).toFixed(d) + "%");
export const fmtK = (n) =>
  n == null ? "-" : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(Math.round(n));

const sum = (arr, k) => arr.reduce((s, c) => s + (c[k] || 0), 0);
const avg = (arr, k) => (arr.length ? sum(arr, k) / arr.length : 0);

// Aggregate stats over the current selection (reacts to the slider).
export function selectionStats(cells, shown) {
  const total = sum(cells, "count") || 1;
  const cov = sum(shown, "count");
  return {
    nZones: shown.length,
    totalCells: cells.length,
    cov,
    total,
    covPct: cov / total,
    chronic: shown.filter((c) => c.klass === "chronic").length,
    emerging: shown.filter((c) => c.klass === "emerging").length,
    impact: sum(shown, "impact_score"),
    forecast: sum(shown, "pred_pressure"),
    repeat: avg(shown, "repeat_share"),
    waste: avg(shown, "reject_rate"),
    perWeek: sum(shown, "count") / WEEKS,
  };
}

// Cumulative violation coverage as you target the top-N zones by `metric`,
// over ALL cells. Used for the Pareto/coverage curve; the slider marks N.
export function coverageCurve(cells, metric, points = 44) {
  const key = METRIC_KEY[metric] || "count";
  const ranked = [...cells].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  const total = sum(cells, "count") || 1;
  let run = 0;
  const cum = ranked.map((c) => (run += c.count || 0));
  const out = [{ n: 0, pct: 0 }];
  for (let i = 1; i <= points; i++) {
    const idx = Math.max(0, Math.round((ranked.length * i) / points) - 1);
    out.push({ n: idx + 1, pct: (cum[idx] / total) * 100 });
  }
  return out;
}

// ---- what-if coverage planner -------------------------------------------
// How much of the city you reach by pre-positioning to the top-N zones ranked
// by `metric`. Returns BOTH violation-capture and impact-capture, because the
// whole point of ranking by impact is that it trades a little raw-ticket
// coverage for much more congestion-impact coverage. Everything is live over
// the passed cells (already area/class filtered by the caller); nothing static.
export function rankedCapture(cells, metric, n) {
  const key = METRIC_KEY[metric] || "count";
  const ranked = [...cells].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  const top = ranked.slice(0, n);
  const totV = sum(cells, "count") || 1;
  const totI = sum(cells, "impact_score") || 1;
  return {
    nZones: top.length,
    violPct: sum(top, "count") / totV,
    impactPct: sum(top, "impact_score") / totI,
    chronic: top.filter((c) => c.klass === "chronic").length,
    next: ranked[top.length] || null, // the marginal zone just outside the cut
  };
}

// Coverage curve for the chart: violation% and impact% captured vs N, ranking
// by `metric`. Used to draw the Pareto with a marker at the current N.
export function coverageSeries(cells, metric, points = 48) {
  const key = METRIC_KEY[metric] || "count";
  const ranked = [...cells].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  const totV = sum(cells, "count") || 1;
  const totI = sum(cells, "impact_score") || 1;
  let cv = 0, ci = 0;
  const cumV = ranked.map((c) => (cv += c.count || 0));
  const cumI = ranked.map((c) => (ci += c.impact_score || 0));
  const out = [{ n: 0, viol: 0, impact: 0 }];
  for (let i = 1; i <= points; i++) {
    const idx = Math.max(0, Math.round((ranked.length * i) / points) - 1);
    out.push({ n: idx + 1, viol: (cumV[idx] / totV) * 100, impact: (cumI[idx] / totI) * 100 });
  }
  return out;
}

// Categorical composition of the selection by count of zones.
export function compositionBy(shown, field) {
  const m = {};
  shown.forEach((c) => {
    const k = c[field] || "-";
    m[k] = (m[k] || 0) + 1;
  });
  return Object.entries(m)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

// Composition weighted by violation volume (e.g. vehicle mix by violations).
export function compositionWeighted(shown, field, weight = "count") {
  const m = {};
  shown.forEach((c) => {
    const k = c[field] || "-";
    m[k] = (m[k] || 0) + (c[weight] || 0);
  });
  return Object.entries(m)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

// The selection, ranked by the active metric (the priority queue).
export function priorityRows(shown, metric, n = 999) {
  const key = METRIC_KEY[metric] || "count";
  return [...shown].sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, n);
}

// Triage doors, derived live from the selection.
export function triageRows(shown, door, n = 20) {
  if (door === "structural")
    return [...shown]
      .filter((c) => c.klass === "chronic")
      .sort((a, b) => (b.count || 0) - (a.count || 0))
      .slice(0, n);
  if (door === "enforcement")
    return [...shown]
      .filter((c) => c.klass === "emerging")
      .sort((a, b) => (b.impact_score || 0) - (a.impact_score || 0))
      .slice(0, n);
  // waste: highest booking-rejection within the targeted set
  return [...shown]
    .filter((c) => (c.reject_rate || 0) > 0)
    .sort((a, b) => (b.reject_rate || 0) - (a.reject_rate || 0))
    .slice(0, n);
}
