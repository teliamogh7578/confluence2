#!/usr/bin/env python3
"""Smoke-test the production pipeline (panel -> backtest -> export_json) on SYNTHETIC
data, so we catch pandas/LightGBM code bugs without the real CSV. Writes to a temp
dir — never touches the committed outputs/. Run with the venv + LD_LIBRARY_PATH set.
"""
import os, sys, tempfile, traceback
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import config as C
import numpy as np
import pandas as pd

# redirect all IO to a temp sandbox
tmp = Path(tempfile.mkdtemp(prefix="astram_smoke_"))
C.DATA_DIR = tmp / "data"; C.OUTPUTS_DIR = tmp / "outputs"
C.DATA_DIR.mkdir(parents=True); C.OUTPUTS_DIR.mkdir(parents=True)
print("temp sandbox:", tmp)


def daypart(h):
    for lo, hi, name in C.DAYPARTS:
        if lo <= h < hi:
            return name
    return "Night"


def synth(n=12000, n_cells=140, seed=0):
    rng = np.random.default_rng(seed)
    base = datetime(2023, 11, 10)
    span_days = (datetime(2024, 3, 31) - base).days
    # hotspot-skewed cell popularity (Pareto-ish)
    pop = 1.0 / (np.arange(1, n_cells + 1) ** 0.8)
    pop /= pop.sum()
    lat = 12.90 + rng.random(n_cells) * 0.12
    lng = 77.50 + rng.random(n_cells) * 0.18
    cells = [f"{round(lat[i],3):.3f}_{round(lng[i],3):.3f}" for i in range(n_cells)]
    stations = rng.choice(["Shivajinagar", "KR Market", "Hebbal", "Bellandur", "Madiwala"], n_cells)
    vehicles = list(C.VEHICLE_FOOTPRINT.keys())
    labels_pool = list(C.VIOLATION_SEVERITY.keys())

    ci = rng.choice(n_cells, size=n, p=pop)
    offs = rng.integers(0, span_days + 1, size=n)
    hrs = rng.choice(range(0, 24), size=n,
                     p=_hour_weights())
    rows = []
    for k in range(n):
        i = int(ci[k])
        d = base + timedelta(days=int(offs[k]), hours=int(hrs[k]),
                             minutes=int(rng.integers(0, 60)))
        veh = vehicles[int(rng.integers(0, len(vehicles)))]
        fp_cls, fp_w = C.VEHICLE_FOOTPRINT[veh]
        lab = labels_pool[int(rng.integers(0, len(labels_pool)))]
        val = rng.choice(["approved", "rejected", "pending"], p=[0.45, 0.20, 0.35])
        rows.append({
            "id": f"S{k}", "cell_id": cells[i], "cell_lat": round(lat[i], 3),
            "cell_lng": round(lng[i], 3), "created_ist": d, "date": d.date(),
            "hour": d.hour, "daypart": daypart(d.hour), "dow": d.weekday(),
            "is_weekend": d.weekday() >= 5, "month": f"{d.year}-{d.month:02d}",
            "week_index": (d.date() - base.date()).days // 7,
            "vehicle": veh, "footprint_class": fp_cls, "footprint_w": fp_w,
            "max_severity": C.VIOLATION_SEVERITY[lab], "n_labels": 1,
            "junction_named": bool(rng.random() < 0.5),
            "validation": val, "is_rejected": val == "rejected",
            "is_approved": val == "approved",
            "is_validated": val in ("approved", "rejected"),
            "plate": f"P{int(rng.integers(0, n//3))}",
            "police_station": stations[i], "center_code": str(i % 50),
        })
    return pd.DataFrame(rows)


def _hour_weights():
    w = np.array([1,2,3,4,4,4,4,4,5,6,7,7,5,3,2,1,1,1,1,1,1,1,1,1], dtype=float)
    return w / w.sum()


def run():
    ev = synth()
    ev.to_parquet(C.DATA_DIR / "events.parquet", index=False)
    print(f"synth events: {len(ev):,} rows, {ev['cell_id'].nunique()} cells, "
          f"weeks {ev['week_index'].min()}..{ev['week_index'].max()}")

    from src import panel, backtest, export_json, deploy, offenders, quality, bias, routing
    print("-> panel");     panel.main()
    print("-> backtest");  backtest.main()
    print("-> export");    export_json.main()
    print("-> deploy");    deploy.main()        # M5/F6
    print("-> offenders"); offenders.main()     # M5/F7
    print("-> quality");   quality.main()       # M5/F8
    print("-> bias");      bias.main()          # M6/F9
    print("-> routing");   routing.main()       # M6

    import json
    for fn in ["meta", "cells", "backtest", "work_orders_structural",
               "work_orders_enforcement", "waste_layer",
               "deploy_plan", "offenders", "quality", "bias", "route"]:
        d = json.load(open(C.OUTPUTS_DIR / f"{fn}.json"))
        print(f"   {fn}: ok ({len(d)})")
    print("SMOKE TEST PASSED")


if __name__ == "__main__":
    try:
        run()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
