// explain.js - turns a cell's raw metrics into plain-English reasons it is a
// high-impact parking hotspot. Each reason is generated ONLY when that cell's
// own data supports it (many fields are sparse/null), with thresholds anchored
// to the dataset's real distribution (p75 ≈ "notable", p90 ≈ "severe").

const WEEKS = 22; // study period spans ~22 weeks

export const ARCHETYPE = {
  "office-morning": "Fills on weekday mornings - commuter & office parking.",
  "school-midday": "Midday surge - school pick-up and drop-off.",
  "early-clearing": "Busy at dawn, clears by mid-morning - early market / loading.",
  "mixed": "No single dominant time-of-day pattern.",
};

export const pct = (x) => Math.round((x || 0) * 100);

// Action door for this cell - mirrors the triage in the Python pipeline.
export function actionTier(klass) {
  if (klass === "chronic")
    return {
      name: "Structural fix → DULT",
      note: "Recurs every month - enforcement alone won't clear it. Refer for kerb redesign / Area Parking Plan.",
    };
  if (klass === "emerging")
    return {
      name: "Active enforcement",
      note: "Rising fast - assign to the tow / patrol queue and intercept before it hardens into a chronic site.",
    };
  return { name: "Monitor", note: "Background activity - not a current priority target." };
}

export function impactReasons(c) {
  const reasons = [];
  const perWeek = Math.round((c.count || 0) / WEEKS);

  reasons.push({
    label: "Sustained volume",
    text: `${(c.count || 0).toLocaleString()} violations logged - about ${perWeek}/week, every week of the study period.`,
    strong: (c.count || 0) >= 200,
  });

  if ((c.severity_mean || 0) >= 1.3)
    reasons.push({
      label: "High-severity offences",
      text: `Violations skew to road-blocking types - main-road, double-parking or footpath (severity ${c.severity_mean.toFixed(2)} of 3).`,
      strong: c.severity_mean >= 2,
    });

  if ((c.footprint_mean || 0) >= 2)
    reasons.push({
      label: "Large-vehicle footprint",
      text: `Cars and larger vehicles dominate (footprint ${c.footprint_mean.toFixed(2)}) - each stopped vehicle eats more roadway.`,
      strong: c.footprint_mean >= 2.5,
    });

  if ((c.junction_share || 0) >= 0.5)
    reasons.push({
      label: "Sits on a junction",
      text: "Mapped to an intersection - vehicles stopping here spill back into the junction and choke turning movements.",
      strong: true,
    });

  if ((c.repeat_share || 0) >= 0.34)
    reasons.push({
      label: "Repeat offenders",
      text: `${pct(c.repeat_share)}% of violations come from repeat vehicles - a small set of plates drives the problem, so targeting works.`,
      strong: c.repeat_share >= 0.5,
    });

  if ((c.reject_rate || 0) >= 0.39)
    reasons.push({
      label: "Enforcement waste",
      text: `${pct(c.reject_rate)}% of booking attempts here are rejected at validation - officer effort is being burned.`,
      strong: c.reject_rate >= 0.6,
    });

  return reasons;
}
