#!/usr/bin/env python3
"""Parkalore — build the M7 curb-management outputs in the sandbox, NON-DESTRUCTIVELY.

Produces supply_fixes.json (D1) + pricing_plan.json (D4) from the EXISTING
outputs/cells.json + outputs/geo_context.json (built by src/geo.py), via the pure
cores in src/supply.py and src/pricing.py. Never touches cells/backtest/M5/M6.

Run: python3 scripts/build_curb_stdlib.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config as C
from src import supply as SUP
from src import pricing as PRI

OUT = C.OUTPUTS_DIR


def dump(name, obj):
    with open(OUT / name, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"  wrote {name} ({(OUT / name).stat().st_size / 1024:.0f} KB)")


def main():
    cells = json.load(open(OUT / "cells.json"))
    geo = json.load(open(OUT / "geo_context.json"))["context"]
    print(f"loaded {len(cells):,} cells, {len(geo):,} grounded")

    supply = SUP.build_supply_plan(cells, geo)
    pricing = PRI.build_pricing_plan(cells, geo)
    dump("supply_fixes.json", supply)
    dump("pricing_plan.json", pricing)

    print("=" * 70)
    print(f"D1 supply : {supply['n_chronic']} chronic | {supply['n_on_arterial']} on arterials "
          f"(clear/enforce) | {supply['n_archetype_corrected']} map corrections")
    print(f"            mix {supply['intervention_mix']}")
    print(f"D4 pricing: {pricing['n_priceable']} priceable | "
          f"Rs {pricing['total_revenue_left_on_table_year']:,}/yr (estimate)")
    print("-" * 70)
    print("Corrected recs for the cells the map re-diagnosed (top 8 chronic):")
    for r in supply["plan"][:8]:
        flag = " [archetype corrected]" if r["archetype_corrected"] else ""
        print(f"  {r['road'][:26]:<26} [{r['road_class'] or '?':<11}] {r['land_use']:<14} -> {r['intervention']}{flag}")
    print("=" * 70)


if __name__ == "__main__":
    main()
