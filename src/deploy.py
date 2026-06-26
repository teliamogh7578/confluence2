"""M5 (F6) — deploy: the K=10 tow-truck shift deployment plan.

Turns the forecast into an OPERATIONAL ORDER: which cells to cover, in which
daypart shift, for the coming week — ranked so K limited tow units hit the most
traffic IMPACT (not the most tickets). This is the predictive answer to pain
point #1: today's patrol is reactive and dawn-to-noon; this pre-positions the
fleet against tomorrow's forecast.

A "slot" = sending one unit to one cell for one daypart shift. Its value is the
expected IMPACT of that shift:
    expected_impact = expected_violations_in_that_daypart x impact_profile
where expected_violations = pred_pressure x daypart_share (the cell's own time
signature) and impact_profile = severity x footprint x junction blend. Every
input is in-dataset — no external data.

DESIGN: the greedy selection (`greedy_plan`) is PURE PYTHON (no pandas) so the
stdlib reference pipeline in scripts/build_outputs_stdlib.py calls the EXACT same
logic the production path does. `main()` builds slots from the parquet/JSON
artifacts and writes outputs/deploy_plan.json.

Run: python -m src.deploy        (after backtest -> export_json)
"""
from __future__ import annotations
import json
from datetime import datetime
import config as C

# Dayparts we actually run a fleet shift in. Night (22-06) is excluded — no shift.
# Evening-peak is KEPT despite being the 0.2% enforcement blind spot: that is
# exactly where predictive deployment can correct today's coverage gap.
DEPLOY_DAYPARTS = ["Early", "Morning-peak", "Midday", "Evening-peak"]


# --------------------------------------------------------------------------- #
#  CORE ALGORITHM  —  greedy impact-coverage with an evening blind-spot probe
# --------------------------------------------------------------------------- #
def greedy_plan(slots, k=C.K_TRUCKS, max_per_cell=C.DEPLOY_MAX_PER_CELL,
                reserve_evening=C.RESERVE_EVENING_UNITS):
    """Choose `k` deployment slots that maximise total expected impact.

    Strategy (two passes over the impact-sorted slots):
      1. RESERVE: place up to `reserve_evening` units on the best Evening-peak
         slot(s) first. Evening shares are ~0.2% citywide, so a purely greedy plan
         would never go out at night — reproducing today's blind spot. One reserved
         probe lets the fleet *test* the gap the historical data can't see.
      2. GREEDY FILL: take the remaining highest-impact slots, never exceeding
         `max_per_cell` units on any one cell (so 10 trucks cover ~10 distinct
         hotspots instead of stacking three dayparts of one mega-cell).

    Args:
        slots:        list of slot dicts, each with at least
                      {"cell_id", "daypart", "expected_impact"} (many per cell).
        k:            number of tow units to place (config.K_TRUCKS = 10).
        max_per_cell: cap on units per cell across the week.
        reserve_evening: units guaranteed to an Evening-peak slot (blind-spot probe).

    Returns: the chosen slots (<= k), each a COPY annotated with "unit" and "rank"
             (1 = highest expected_impact), ordered highest impact first.
    """
    ranked = sorted(slots, key=lambda s: s["expected_impact"], reverse=True)
    chosen, per_cell, taken = [], {}, set()

    def take(s):
        per_cell[s["cell_id"]] = per_cell.get(s["cell_id"], 0) + 1
        taken.add((s["cell_id"], s["daypart"]))
        chosen.append(dict(s))

    # (1) reserve the evening blind-spot probe(s)
    evenings = 0
    for s in ranked:
        if evenings >= reserve_evening or len(chosen) >= k:
            break
        if s["daypart"] == C.EVENING and per_cell.get(s["cell_id"], 0) < max_per_cell:
            take(s)
            evenings += 1

    # (2) impact-greedy fill, capped per cell
    for s in ranked:
        if len(chosen) >= k:
            break
        if (s["cell_id"], s["daypart"]) in taken:
            continue
        if per_cell.get(s["cell_id"], 0) >= max_per_cell:
            continue
        take(s)

    chosen.sort(key=lambda s: s["expected_impact"], reverse=True)
    for i, s in enumerate(chosen, 1):
        s["unit"], s["rank"] = i, i
    return chosen


# --------------------------------------------------------------------------- #
#  Slot construction  —  shared, pure-python (no pandas)
# --------------------------------------------------------------------------- #
def impact_profile_of(rec) -> float:
    """severity x footprint x junction blend — the same formula as src/impact.py,
    recomputed from a plain cell record (so this module needs no parquet)."""
    return (rec["severity_mean"] * rec["footprint_mean"]
            * (1 + (C.JUNCTION_FACTOR - 1) * rec["junction_share"]))


def build_slots(cell_records, daypart_shares):
    """Expand active cells into (cell x daypart) deployment slots.

    Args:
        cell_records:   list of per-cell dicts (the cells.json records). Needs
                        cell_id, lat, lng, station, pred_pressure, klass,
                        severity_mean, footprint_mean, junction_share.
        daypart_shares: {cell_id: {daypart: share}} — fraction of the cell's
                        bookings in each daypart (its time signature).

    Returns: flat list of slot dicts for the DEPLOY_DAYPARTS.
    """
    slots = []
    for rec in cell_records:
        prof = impact_profile_of(rec)
        shares = daypart_shares.get(rec["cell_id"], {})
        for dp in DEPLOY_DAYPARTS:
            share = shares.get(dp, 0.0)
            exp_viol = rec["pred_pressure"] * share
            slots.append({
                "cell_id": rec["cell_id"],
                "lat": rec["lat"], "lng": rec["lng"],
                "station": rec.get("station"),
                "daypart": dp,
                "klass": rec.get("klass", "stable"),
                "expected_violations": round(exp_viol, 3),
                "expected_impact": round(exp_viol * prof, 3),
            })
    return slots


def summarize(plan, all_slots) -> dict:
    """Coverage proof: what share of the total deployable impact K units capture,
    plus the daypart mix of the chosen plan."""
    # best achievable per cell (one shift per cell) = the realistic ceiling
    best_per_cell = {}
    for s in all_slots:
        cid = s["cell_id"]
        if s["expected_impact"] > best_per_cell.get(cid, 0.0):
            best_per_cell[cid] = s["expected_impact"]
    ceiling = sum(best_per_cell.values()) or 1.0
    captured = sum(s["expected_impact"] for s in plan)
    mix = {}
    for s in plan:
        mix[s["daypart"]] = mix.get(s["daypart"], 0) + 1
    return {
        "total_expected_impact": round(captured, 2),
        "impact_captured_share": round(captured / ceiling, 4),
        "cells_covered": len({s["cell_id"] for s in plan}),
        "daypart_mix": mix,
    }


def build_plan(cell_records, daypart_shares, k=C.K_TRUCKS):
    """End-to-end: records + signatures -> the deploy_plan.json object."""
    slots = build_slots(cell_records, daypart_shares)
    plan = greedy_plan(slots, k=k)
    return {
        "k": k,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "dayparts": DEPLOY_DAYPARTS,
        "plan": plan,
        "summary": summarize(plan, slots),
    }


# --------------------------------------------------------------------------- #
#  Production entry point  (pandas — Ankush runs this on the venv)
# --------------------------------------------------------------------------- #
def main():
    import pandas as pd

    cells = json.load(open(C.OUTPUTS_DIR / "cells.json"))          # the contract
    events = pd.read_parquet(C.DATA_DIR / "events.parquet")

    # daypart shares per cell, straight from the events (in-dataset signature)
    tot = events.groupby("cell_id").size()
    dp = events.groupby(["cell_id", "daypart"]).size() / tot
    daypart_shares: dict[str, dict[str, float]] = {}
    for (cid, d), v in dp.items():
        daypart_shares.setdefault(cid, {})[d] = float(v)

    obj = build_plan(cells, daypart_shares)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "deploy_plan.json", "w"), separators=(",", ":"))
    s = obj["summary"]
    print(f"deploy: {len(obj['plan'])} units | "
          f"{s['cells_covered']} cells | "
          f"impact captured {s['impact_captured_share'] * 100:.1f}% of ceiling | "
          f"daypart mix {s['daypart_mix']}")


if __name__ == "__main__":
    main()
