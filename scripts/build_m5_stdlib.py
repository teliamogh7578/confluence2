#!/usr/bin/env python3
"""Parkalore — build ONLY the M5 outputs in the sandbox, NON-DESTRUCTIVELY.

Produces deploy_plan.json, offenders.json, quality.json from the EXISTING
outputs/cells.json (which may be the real LightGBM map) + the provided CSV. It
never touches cells.json / backtest.json / work_orders / waste — so the M5 layer
can be refreshed without re-running the LightGBM pipeline, and we can verify the
src/{deploy,offenders,quality}.py logic on the real 298k rows here in the sandbox.

The forecast-dependent piece (deploy_plan) is built from cells.json, so it stays
consistent with whatever model produced the map. offenders/quality read the raw
CSV and are model-independent.

Run: python3 scripts/build_m5_stdlib.py
"""
import csv
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config as C
from src import deploy as DEPLOY
from src import offenders as OFF
from src import quality as QUAL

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


def nn(v):
    return None if (v is None or v == C.NULL or v == "") else v


def parse_labels(s):
    if not s or s == C.NULL:
        return []
    try:
        v = json.loads(s)
        return v if isinstance(v, list) else []
    except json.JSONDecodeError:
        return []


def severity_of(labels):
    parking = [x for x in labels if x not in C.NON_PARKING_LABELS]
    return max((C.VIOLATION_SEVERITY.get(x, C.DEFAULT_SEVERITY) for x in parking),
               default=C.DEFAULT_SEVERITY)


def in_train(d):
    return d <= datetime.strptime(C.TRAIN_END, "%Y-%m-%d").date()


def in_test(d):
    lo = datetime.strptime(C.TEST_START, "%Y-%m-%d").date()
    hi = datetime.strptime(C.TEST_END, "%Y-%m-%d").date()
    return lo <= d <= hi


def dump(name, obj):
    with open(OUT / name, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"  wrote {name} ({(OUT / name).stat().st_size / 1024:.0f} KB)")


def main():
    cells = json.load(open(OUT / "cells.json"))
    active_ids = {r["cell_id"] for r in cells}
    print(f"loaded {len(cells):,} active cells from cells.json")

    # ---- pass 1: plate counts ----
    plate_c = Counter()
    with open(CSV_PATH, newline="", encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f):
            p = nn(row.get("vehicle_number"))
            if p:
                plate_c[p] += 1
    repeat = set(p for p, c in plate_c.items() if c >= 2)

    # ---- pass 2: accumulate daypart shares, offenders, quality ----
    dp_counts = defaultdict(Counter)         # cid -> daypart Counter
    cell_n = Counter()
    off = defaultdict(lambda: {"count": 0, "impact": 0.0,
                               "cells": Counter(), "station": Counter()})
    q_seg = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    q_cell_tr = defaultdict(lambda: [0, 0])
    q_test = []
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
            d = dt.date()
            cid = f"{lat:.3f}_{lng:.3f}"
            labels = parse_labels(row.get("violation_type"))
            sev = severity_of(labels)
            veh = nn(row.get("updated_vehicle_type")) or nn(row.get("vehicle_type")) or "UNKNOWN"
            _, fp_w = C.VEHICLE_FOOTPRINT.get(veh, C.DEFAULT_FOOTPRINT)
            j = nn(row.get("junction_name"))
            junc = 1 if (j and j != C.NO_JUNCTION) else 0
            dp = daypart(dt.hour)
            val = (nn(row.get("validation_status")) or "pending").lower()
            plate = nn(row.get("vehicle_number"))
            ps = nn(row.get("police_station"))

            cell_n[cid] += 1
            dp_counts[cid][dp] += 1

            if plate in repeat:
                o = off[plate]
                o["count"] += 1
                o["impact"] += sev * fp_w * (C.JUNCTION_FACTOR if junc else 1.0)
                o["cells"][(lat, lng)] += 1
                if ps:
                    o["station"][ps] += 1

            if val in (C.VALID_APPROVED, C.VALID_REJECTED):
                y = 1 if val == C.VALID_REJECTED else 0
                jl = "At a junction" if junc else "Mid-block"
                if in_train(d):
                    for fname, value in (("Station", ps), ("Vehicle", veh),
                                         ("Daypart", dp), ("Junction", jl)):
                        if value is not None:
                            seg = q_seg[fname][value]
                            seg[0] += 1
                            seg[1] += y
                    qc = q_cell_tr[cid]
                    qc[0] += 1
                    qc[1] += y
                elif in_test(d):
                    q_test.append((cid, ps, veh, dp, jl, y))

    # ---- F6: deployment plan (from the LightGBM cells.json) ----
    daypart_shares = {
        cid: {d: cnt / (cell_n[cid] or 1) for d, cnt in dp_counts[cid].items()}
        for cid in active_ids
    }
    deploy_plan = DEPLOY.build_plan(cells, daypart_shares)

    # ---- F7: offender watchlist ----
    plates = [{
        "plate_hash": OFF.hash_plate(p),
        "count": o["count"], "impact": o["impact"],
        "station": o["station"].most_common(1)[0][0] if o["station"] else None,
        "top_violation": None, "cells": dict(o["cells"]),
    } for p, o in off.items()]
    offenders = OFF.build_watchlist(plates, total_rows=n, total_plates=len(plate_c))

    # ---- F8: booking-quality (segment baseline) ----
    tr_n = sum(a[0] for a in q_cell_tr.values())
    tr_rej = sum(a[1] for a in q_cell_tr.values())
    base_tr = tr_rej / tr_n if tr_n else 0.0
    te_n = len(q_test)
    base = (sum(t[5] for t in q_test) / te_n) if te_n else base_tr
    rmap = {f: {v: a[1] / a[0] for v, a in segs.items()} for f, segs in q_seg.items()}
    cell_rate = {cid: a[1] / a[0] for cid, a in q_cell_tr.items()}
    scored = []
    for cid_, ps_, veh_, dp_, jl_, y in q_test:
        vals = []
        for f, key in (("Station", ps_), ("Vehicle", veh_), ("Daypart", dp_), ("Junction", jl_)):
            r = rmap.get(f, {}).get(key)
            if r is not None:
                vals.append(r)
        cr = cell_rate.get(cid_)
        if cr is not None:
            vals.append(cr)
            vals.append(cr)
        scored.append((sum(vals) / len(vals) if vals else base_tr, y))
    quality = {
        "target": "rejected vs approved (validated bookings only)",
        "train_period": f"{C.TRAIN_START}..{C.TRAIN_END}",
        "test_period": C.TEST_START[:7],
        "n_validated_train": tr_n, "n_validated_test": te_n,
        "base_reject_rate": round(base, 3),
        "model": "segment-baseline (stdlib) - run src/quality.py for LightGBM + AUC",
        "auc": round(QUAL.auc_score(scored), 3),
        "lift_curve": QUAL.lift_curve(scored),
        "drivers": QUAL.rank_segments(q_seg, base_tr),
        "importances": [],
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }

    OUT.mkdir(exist_ok=True)
    dump("deploy_plan.json", deploy_plan)
    dump("offenders.json", offenders)
    dump("quality.json", quality)

    ds = deploy_plan["summary"]
    osum = offenders["summary"]
    print("=" * 64)
    print(f"rows {n:,} | active cells {len(active_ids):,}")
    print(f"F6 deploy : {len(deploy_plan['plan'])} units | "
          f"{ds['impact_captured_share'] * 100:.1f}% of impact ceiling | "
          f"cells {ds['cells_covered']} | mix {ds['daypart_mix']}")
    print(f"F7 offend : {osum['n_repeat']:,} repeat plates "
          f"({osum['repeat_plate_share'] * 100:.1f}% of plates, "
          f"{osum['repeat_volume_share'] * 100:.1f}% of volume) | "
          f"resident {osum['resident_share'] * 100:.0f}% | worst {osum['worst_count']}")
    print(f"F8 quality: base reject {quality['base_reject_rate'] * 100:.1f}% | "
          f"AUC {quality['auc']:.3f} | "
          f"top driver {quality['drivers'][0]['feature']}={quality['drivers'][0]['segment']} "
          f"({quality['drivers'][0]['reject_rate'] * 100:.0f}%)")
    print("=" * 64)


if __name__ == "__main__":
    main()
