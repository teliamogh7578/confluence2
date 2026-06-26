#!/usr/bin/env python3
"""Parkalore — build the M6 outputs in the sandbox, NON-DESTRUCTIVELY.

Produces bias.json (F9) and route.json from the EXISTING outputs/cells.json
(the real LightGBM map) + the provided CSV. It never touches cells.json /
backtest.json / the M5 files — so the M6 layer can be refreshed without re-running
the LightGBM pipeline, and we can verify the src/{bias,routing}.py pure cores on
the real 298k rows here in the sandbox.

Mirrors scripts/build_m5_stdlib.py.

Run: python3 scripts/build_m6_stdlib.py
"""
import csv
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config as C
from src import bias as BIAS
from src import routing as ROUTE

CSV_PATH = C.DATA_CSV
OUT = C.OUTPUTS_DIR


def daypart(h):
    for lo, hi, name in C.DAYPARTS:
        if lo <= h < hi:
            return name
    return "Night"


def parse_dt_ist(s):
    if not s or s == C.NULL:
        return None
    try:
        return datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S") + C.IST_OFFSET
    except ValueError:
        return None


def dump(name, obj):
    with open(OUT / name, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"  wrote {name} ({(OUT / name).stat().st_size / 1024:.0f} KB)")


def main():
    cells = json.load(open(OUT / "cells.json"))
    active_ids = {r["cell_id"] for r in cells}
    print(f"loaded {len(cells):,} active cells from cells.json")

    # ---- one CSV pass: citywide + per-cell daypart counts ----
    daypart_counts = Counter()          # citywide
    dp_counts = defaultdict(Counter)     # cid -> daypart Counter
    cell_n = Counter()
    n = 0
    with open(CSV_PATH, newline="", encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f):
            dt = parse_dt_ist(row.get("created_datetime"))
            if dt is None:
                continue
            try:
                lat = round(float(row["latitude"]), C.GRID_DP)
                lng = round(float(row["longitude"]), C.GRID_DP)
            except (ValueError, KeyError):
                continue
            n += 1
            dp = daypart(dt.hour)
            daypart_counts[dp] += 1
            cid = f"{lat:.3f}_{lng:.3f}"
            cell_n[cid] += 1
            dp_counts[cid][dp] += 1

    daypart_shares = {
        cid: {d: cnt / (cell_n[cid] or 1) for d, cnt in dp_counts[cid].items()}
        for cid in active_ids
    }

    # ---- F9: bias / coverage gap ----
    bias = BIAS.build_bias(cells, dict(daypart_counts), daypart_shares)

    # ---- routing: sequence the existing deploy_plan into a fleet route ----
    deploy_plan = json.load(open(OUT / "deploy_plan.json"))
    route = ROUTE.build_route(deploy_plan)

    OUT.mkdir(exist_ok=True)
    dump("bias.json", bias)
    dump("route.json", route)

    b = bias["blind_spot"]
    print("=" * 64)
    print(f"rows {n:,} | active cells {len(active_ids):,}")
    print(f"F9 bias   : peak {b['peak_daypart']} {b['peak_share']*100:.1f}% vs "
          f"evening {b['evening_share']*100:.2f}% "
          f"({b['peak_to_evening_ratio']}x) | dawn-to-noon {b['dawn_to_noon_share']*100:.1f}%")
    g = bias["gap_leaderboard"][0]
    print(f"            top evening-probe target: {g['station']} "
          f"(impact {g['impact_score']}, midday {g['midday_share']*100:.0f}%, "
          f"evening {g['observed_evening_share']*100:.2f}%, gap_score {g['gap_score']})")
    print(f"route     : {len(route['stops'])} stops | {route['total_km']} km | "
          f"~{route['est_minutes']} min | {route['method']}")
    print("=" * 64)


if __name__ == "__main__":
    main()
