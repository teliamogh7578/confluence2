"""M6 (F9) — bias: the observed-vs-expected enforcement coverage gap.

The single most important caveat in this whole product: our dataset measures
ENFORCEMENT, not violations. A cell with zero evening tickets is not a cell with
zero evening violations — it is a cell no officer visited in the evening. ~82% of
all bookings land 6am-2pm; the 17-22h evening peak (Bengaluru's worst congestion
window) gets 0.2%. That is a coverage decision, not an absence of cars.

This module makes that bias legible and ACTIONABLE without inventing any demand
number (the "Hybrid" honesty posture):

  1. supply_curve / blind_spot   — the indisputable, descriptive headline: when
     enforcement actually happens, citywide. No assumptions, straight from the data.
  2. evening_gap_score           — ranks the cells the reserved evening probe unit
     (see src/deploy.py) should hit. Uses ONLY in-dataset signal: a cell's own
     impact, how commercial its daytime signature is, and whether it is chronic.
     We never claim "this cell has N hidden evening violations" — only "this
     high-impact, commercially-active zone is currently watched in daylight and
     never after dark, so it is the best place to test the blind spot."

DESIGN: the cores are PURE PYTHON (plain dicts/lists) so scripts/build_m6_stdlib.py
verifies them on the real 298k rows in a sandbox with no pandas; main() wraps them
with pandas for the production pipeline. Mirrors src/deploy.py.

Run: python -m src.bias        (after export_json; reads outputs/cells.json)
"""
from __future__ import annotations
import json
from datetime import datetime
import config as C

# Dayparts in time order for the supply curve (Night last; from config).
DAYPART_ORDER = [name for _, _, name in C.DAYPARTS]
# Shifts where a fleet actually deploys (mirrors src.deploy.DEPLOY_DAYPARTS).
DAYTIME_COMMERCIAL = ["Midday", C.EVENING]   # afternoon-into-evening commercial weight
GAP_TOP_N = 40

# How much more we prioritise a persistent zone as a probe target. Documented,
# in-dataset (klass comes from our own month-to-month persistence), not external.
CHRONIC_FACTOR = {"chronic": 1.3, "emerging": 1.1, "stable": 1.0}


# --------------------------------------------------------------------------- #
#  Descriptive headline  —  when does enforcement happen? (zero assumptions)
# --------------------------------------------------------------------------- #
def supply_curve(daypart_counts: dict) -> list:
    """Citywide observed share of bookings per daypart, in time order.

    Args:  daypart_counts: {daypart_name: int booking count} over all rows.
    Returns: [{daypart, count, share}] ordered Early..Night.
    """
    total = sum(daypart_counts.values()) or 1
    return [{"daypart": d, "count": int(daypart_counts.get(d, 0)),
             "share": round(daypart_counts.get(d, 0) / total, 5)}
            for d in DAYPART_ORDER]


def blind_spot(curve: list) -> dict:
    """The headline numbers: the peak shift vs the evening blind spot."""
    by = {r["daypart"]: r for r in curve}
    # peak among real shifts (exclude Night — there is no night shift at all)
    shifts = [r for r in curve if r["daypart"] != "Night"]
    peak = max(shifts, key=lambda r: r["share"]) if shifts else curve[0]
    evening = by.get(C.EVENING, {"share": 0.0, "count": 0})
    ev_share = evening["share"] or 0.0
    dawn_to_noon = sum(by.get(d, {}).get("share", 0.0) for d in ("Early", "Morning-peak"))
    return {
        "peak_daypart": peak["daypart"],
        "peak_share": peak["share"],
        "evening_daypart": C.EVENING,
        "evening_share": ev_share,
        "evening_count": evening["count"],
        "dawn_to_noon_share": round(dawn_to_noon, 5),
        "peak_to_evening_ratio": round(peak["share"] / ev_share) if ev_share else None,
    }


# --------------------------------------------------------------------------- #
#  Actionable gap  —  which cells should the evening probe unit hit?
# --------------------------------------------------------------------------- #
def commercial_signature(shares: dict) -> float:
    """Afternoon-into-evening weight of a cell's OWN time signature: the share of
    its bookings that fall in the midday + evening window. High for markets/retail
    that stay busy after office hours — exactly the land-use whose evening demand
    today's dawn-to-noon enforcement cannot see."""
    return sum(shares.get(d, 0.0) for d in DAYTIME_COMMERCIAL)


def evening_gap_score(cell: dict, shares: dict) -> float:
    """impact x commercial_signature x chronic_factor — all in-dataset.

    NOT a predicted evening violation count. A ranking of where a single evening
    probe unit would most likely surface the violations the daytime data misses:
    high traffic-impact zones with a commercial daytime signature that recur."""
    cf = CHRONIC_FACTOR.get(cell.get("klass", "stable"), 1.0)
    return cell.get("impact_score", 0.0) * commercial_signature(shares) * cf


def gap_leaderboard(cells: list, daypart_shares: dict, top_n: int = GAP_TOP_N) -> list:
    """Rank cells as evening-probe targets; carry their observed evening share so
    the gap is visible (it is ~0 almost everywhere — that is the point)."""
    rows = []
    for c in cells:
        shares = daypart_shares.get(c["cell_id"], {})
        rows.append({
            "cell_id": c["cell_id"], "lat": c["lat"], "lng": c["lng"],
            "station": c.get("station"), "klass": c.get("klass", "stable"),
            "archetype": c.get("archetype"), "top_vehicle": c.get("top_vehicle"),
            "impact_score": round(c.get("impact_score", 0.0), 1),
            "count": c.get("count", 0),
            "midday_share": round(shares.get("Midday", 0.0), 4),
            "observed_evening_share": round(shares.get(C.EVENING, 0.0), 4),
            "commercial_signature": round(commercial_signature(shares), 4),
            "gap_score": round(evening_gap_score(c, shares), 1),
        })
    rows.sort(key=lambda r: r["gap_score"], reverse=True)
    for i, r in enumerate(rows[:top_n], 1):
        r["gap_rank"] = i
    return rows[:top_n]


def archetype_mix(cells: list) -> list:
    """Land-use composition of the active map — the supporting argument that the
    top zones are commercial/office areas that structurally generate evening trips."""
    m = {}
    for c in cells:
        a = c.get("archetype") or "mixed"
        m[a] = m.get(a, 0) + 1
    return sorted(({"archetype": a, "n": n} for a, n in m.items()),
                  key=lambda r: r["n"], reverse=True)


def build_bias(cells: list, daypart_counts: dict, daypart_shares: dict) -> dict:
    """End-to-end -> the bias.json object."""
    curve = supply_curve(daypart_counts)
    bs = blind_spot(curve)
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "supply_curve": curve,
        "blind_spot": bs,
        "archetype_mix": archetype_mix(cells),
        "gap_leaderboard": gap_leaderboard(cells, daypart_shares),
        "method_note": (
            "Enforcement data measures when officers issue tickets, not when "
            "violations occur. The supply curve is purely descriptive (no "
            "assumptions). The evening-gap ranking uses only in-dataset signal — "
            "impact x a cell's own midday/evening commercial weight x persistence "
            "— to prioritise probe targets; it does not estimate hidden volume."
        ),
    }


# --------------------------------------------------------------------------- #
#  Production entry point  (pandas — Ankush runs this on the venv)
# --------------------------------------------------------------------------- #
def main():
    import pandas as pd

    cells = json.load(open(C.OUTPUTS_DIR / "cells.json"))
    events = pd.read_parquet(C.DATA_DIR / "events.parquet")

    daypart_counts = {d: int(v) for d, v in events.groupby("daypart").size().items()}
    tot = events.groupby("cell_id").size()
    dp = events.groupby(["cell_id", "daypart"]).size() / tot
    daypart_shares: dict = {}
    for (cid, d), v in dp.items():
        daypart_shares.setdefault(cid, {})[d] = float(v)

    obj = build_bias(cells, daypart_counts, daypart_shares)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "bias.json", "w"), separators=(",", ":"))
    b = obj["blind_spot"]
    print(f"bias: peak {b['peak_daypart']} {b['peak_share']*100:.1f}% vs "
          f"evening {b['evening_share']*100:.2f}% "
          f"({b['peak_to_evening_ratio']}x) | "
          f"top gap zone {obj['gap_leaderboard'][0]['station']} "
          f"(score {obj['gap_leaderboard'][0]['gap_score']})")


if __name__ == "__main__":
    main()
