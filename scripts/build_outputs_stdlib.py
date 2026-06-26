#!/usr/bin/env python3
"""Parkalore — stdlib reference pipeline (sandbox-runnable, NO deps).

Produces the REAL outputs/*.json the web app reads, computed on the provided CSV.
The forecast here is the PERSISTENCE baseline (last-4-week mean) — a valid ~55%-
capture forecast. The production src/ pipeline (pandas + LightGBM) emits the SAME
contract with a stronger model + full lift; run it on a venv to upgrade outputs.

Mirrors src/ingest.py + src/panel.py + src/impact.py + src/triage.py.
Run: python3 scripts/build_outputs_stdlib.py
"""
import csv, json, os, sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config as C
from src import deploy as DEPLOY        # M5/F6 — shared greedy + slot builders
from src import offenders as OFF        # M5/F7 — shared resident/roaming logic
from src import quality as QUAL         # M5/F8 — shared AUC / lift / segment rank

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


def main():
    OUT.mkdir(exist_ok=True)

    # ---- pass 1: plate counts + global min date ----
    plate_c = Counter()
    dt_min = None
    with open(CSV_PATH, newline="", encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f):
            dt = parse_dt_ist(row.get("created_datetime"))
            if dt is None:
                continue
            if dt_min is None or dt < dt_min:
                dt_min = dt
            p = nn(row.get("vehicle_number"))
            if p:
                plate_c[p] += 1
    base = dt_min.date()
    repeat = set(p for p, c in plate_c.items() if c >= 2)

    # ---- pass 2: accumulate ----
    cw = Counter()                                  # (cell, week) -> count
    cell = defaultdict(lambda: {
        "lat": None, "lng": None, "n": 0, "sev": 0.0, "fp": 0.0, "junc": 0,
        "rep": 0, "val": 0, "rej": 0, "weeks": set(), "lastwk": 0,
        "station": Counter(), "label": Counter(), "veh": Counter(),
        "dp": Counter(), "dow": Counter(),
        "train": 0, "test": 0, "month": Counter(),
    })
    # M5/F7 — per repeat-plate accumulation (cells visited, impact, station)
    off = defaultdict(lambda: {"count": 0, "impact": 0.0,
                               "cells": Counter(), "station": Counter()})
    # M5/F8 — booking-quality: train segment counts + cell rates + test rows
    q_seg = defaultdict(lambda: defaultdict(lambda: [0, 0]))   # feature -> value -> [n, rej]
    q_cell_tr = defaultdict(lambda: [0, 0])                    # cell -> [n, rej] (train)
    q_test = []                                                # (cid, ps, veh, dp, jl, y)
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
            wk = (d - base).days // 7
            cid = f"{lat:.3f}_{lng:.3f}"
            labels = parse_labels(row.get("violation_type"))
            sev = severity_of(labels)
            veh = nn(row.get("updated_vehicle_type")) or nn(row.get("vehicle_type")) or "UNKNOWN"
            fp_cls, fp_w = C.VEHICLE_FOOTPRINT.get(veh, C.DEFAULT_FOOTPRINT)
            j = nn(row.get("junction_name"))
            junc = 1 if (j and j != C.NO_JUNCTION) else 0
            dp = daypart(dt.hour)
            val = (nn(row.get("validation_status")) or "pending").lower()
            plate = nn(row.get("vehicle_number"))
            ps = nn(row.get("police_station"))
            mon = f"{d.year}-{d.month:02d}"

            cw[(cid, wk)] += 1
            c = cell[cid]
            c["lat"] = lat; c["lng"] = lng; c["n"] += 1
            c["sev"] += sev; c["fp"] += fp_w; c["junc"] += junc
            if plate in repeat: c["rep"] += 1
            if val in (C.VALID_APPROVED, C.VALID_REJECTED):
                c["val"] += 1
                if val == C.VALID_REJECTED: c["rej"] += 1
            c["weeks"].add(wk); c["lastwk"] = max(c["lastwk"], wk)
            if ps: c["station"][ps] += 1
            for L in labels: c["label"][L] += 1
            c["veh"][veh] += 1
            c["dp"][dp] += 1
            c["dow"][dt.weekday()] += 1
            if in_train(d): c["train"] += 1
            if in_test(d): c["test"] += 1
            c["month"][mon] += 1

            # ---- M5/F7: repeat-offender accumulation ----
            if plate in repeat:
                o = off[plate]
                o["count"] += 1
                o["impact"] += sev * fp_w * (C.JUNCTION_FACTOR if junc else 1.0)
                o["cells"][(lat, lng)] += 1
                if ps: o["station"][ps] += 1

            # ---- M5/F8: booking-quality (validated rows, time-split) ----
            if val in (C.VALID_APPROVED, C.VALID_REJECTED):
                y = 1 if val == C.VALID_REJECTED else 0
                jl = "At a junction" if junc else "Mid-block"
                if in_train(d):
                    for fname, value in (("Station", ps), ("Vehicle", veh),
                                         ("Daypart", dp), ("Junction", jl)):
                        if value is not None:
                            seg = q_seg[fname][value]
                            seg[0] += 1; seg[1] += y
                    qc = q_cell_tr[cid]; qc[0] += 1; qc[1] += y
                elif in_test(d):
                    q_test.append((cid, ps, veh, dp, jl, y))

    max_week = max(w for _, w in cw)
    train_max_week = max((w for (_, w) in cw
                          if (base + timedelta(days=7 * w)) <= datetime.strptime(C.TRAIN_END, "%Y-%m-%d").date()),
                         default=max_week)
    last4 = set(range(train_max_week - 3, train_max_week + 1))

    # ---- active filter ----
    recent_cut = max_week - C.RECENT_WEEKS + 1
    for cid, c in cell.items():
        c["active"] = (len(c["weeks"]) >= C.MIN_ACTIVE_WEEKS) or (c["lastwk"] >= recent_cut)
    active = {cid for cid, c in cell.items() if c["active"]}

    # ================= M2: backtest baselines =================
    train_count = {cid: c["train"] for cid, c in cell.items()}
    test_count = {cid: c["test"] for cid, c in cell.items()}
    last4_count = defaultdict(int)
    for (cid, wk), v in cw.items():
        if wk in last4:
            last4_count[cid] += v
    total_test = sum(test_count.values()) or 1

    def capture(rank_key, N):
        order = sorted(cell.keys(), key=lambda x: rank_key.get(x, 0), reverse=True)
        return sum(test_count.get(x, 0) for x in order[:N]) / total_test

    Ns = list(range(25, 601, 25))
    curve = []
    for N in Ns:
        curve.append({
            "n": N,
            "persistence": round(capture(last4_count, N), 4),
            "all_history": round(capture(train_count, N), 4),
            "oracle": round(capture(test_count, N), 4),
            "model": round(capture(last4_count, N), 4),     # = persistence until LightGBM run
        })
    static154 = round(capture(train_count, C.STATIC_LIST_N), 4)

    def cap_at(rk, N):
        return round(capture(rk, N), 4)

    backtest = {
        "train_period": f"{C.TRAIN_START}..{C.TRAIN_END}",
        "test_period": C.TEST_START[:7],
        "total_test_violations": total_test,
        "model_is_baseline": True,
        "note": "model = persistence baseline in stdlib; run src/ (LightGBM) to populate the real lift.",
        "curve": curve,
        "static154": {"n": C.STATIC_LIST_N, "capture": static154},
        "metrics": {
            "persistence@300": cap_at(last4_count, 300),
            "all_history@300": cap_at(train_count, 300),
            "oracle@300": cap_at(test_count, 300),
            "persistence@154": cap_at(last4_count, 154),
            "oracle@154": cap_at(test_count, 154),
        },
    }

    # ================= M3: chronic / impact / triage =================
    full_months = ["2023-12", "2024-01", "2024-02"]
    monthly_top = []
    for m in full_months:
        ranked = sorted(cell.keys(), key=lambda x: cell[x]["month"].get(m, 0), reverse=True)
        monthly_top.append(set(ranked[:150]))
    chronic = set.intersection(*monthly_top) if monthly_top else set()

    def profile(c):
        tot = c["n"] or 1
        return {
            "severity_mean": c["sev"] / tot,
            "footprint_mean": c["fp"] / tot,
            "junction_share": c["junc"] / tot,
            "repeat_share": c["rep"] / tot,
            "reject_rate": (c["rej"] / c["val"]) if c["val"] else 0.0,
        }

    def archetype(c):
        tot = c["n"] or 1
        wknd = (c["dow"].get(5, 0) + c["dow"].get(6, 0)) / tot
        mid = c["dp"].get("Midday", 0) / tot
        morn = c["dp"].get("Morning-peak", 0) / tot
        early = c["dp"].get("Early", 0) / tot
        if wknd >= 0.40: return "weekend-market"
        if mid >= 0.20: return "school-midday"
        if morn >= 0.55: return "office-morning"
        if early >= 0.40: return "early-clearing"
        return "mixed"

    def pretty(label):
        return label.title().replace("Etc", "").strip()

    # build active-cell records
    cells_out = []
    for cid in active:
        c = cell[cid]
        pr = profile(c)
        pred = last4_count.get(cid, 0) / 4.0            # persistence (per-week)
        impact_profile = pr["severity_mean"] * pr["footprint_mean"] * \
            (1 + (C.JUNCTION_FACTOR - 1) * pr["junction_share"])
        impact = pred * impact_profile
        # rising?
        first_half = sum(cw.get((cid, w), 0) for w in range(0, train_max_week - 3))
        fh_weeks = max(1, train_max_week - 3)
        rising = (pred > (first_half / fh_weeks) * 1.2) and last4_count.get(cid, 0) >= 3
        klass = "chronic" if cid in chronic else ("emerging" if rising else "stable")
        cells_out.append({
            "cell_id": cid, "lat": c["lat"], "lng": c["lng"],
            "station": c["station"].most_common(1)[0][0] if c["station"] else None,
            "count": c["n"],
            "pred_pressure": round(pred, 3),
            "impact_score": round(impact, 3),
            "klass": klass,
            "archetype": archetype(c),
            "reject_rate": round(pr["reject_rate"], 3),
            "severity_mean": round(pr["severity_mean"], 3),
            "footprint_mean": round(pr["footprint_mean"], 3),
            "junction_share": round(pr["junction_share"], 3),
            "repeat_share": round(pr["repeat_share"], 3),
            "top_violation": pretty(c["label"].most_common(1)[0][0]) if c["label"] else None,
            "top_vehicle": c["veh"].most_common(1)[0][0] if c["veh"] else None,
        })

    # ranks
    cells_out.sort(key=lambda r: r["pred_pressure"], reverse=True)
    for i, r in enumerate(cells_out, 1): r["risk_rank"] = i
    cells_out.sort(key=lambda r: r["impact_score"], reverse=True)
    for i, r in enumerate(cells_out, 1): r["impact_rank"] = i

    by_id = {r["cell_id"]: r for r in cells_out}

    # work orders
    structural = []
    for cid in sorted(chronic, key=lambda x: cell[x]["n"], reverse=True):
        if cid not in by_id:        # chronic should be active, but guard
            continue
        r = by_id[cid]
        pr = profile(cell[cid])
        if pr["junction_share"] >= 0.5: rec = "Designated bay + junction protection"
        elif r["footprint_mean"] >= 2.5: rec = "Paid off-street / LCV bay"
        elif pr["repeat_share"] >= 0.4: rec = "Resident permit + bollards"
        else: rec = "Paid on-street parking (Area Parking Plan)"
        structural.append({**r, "recommend": rec, "evidence": {
            "months_top150": 3, "repeat_share": r["repeat_share"],
            "footprint_mean": r["footprint_mean"]}})

    enforcement = [r for r in sorted(cells_out, key=lambda x: x["impact_score"], reverse=True)
                   if r["klass"] != "chronic"][:60]

    waste = sorted([r for r in cells_out if r["reject_rate"] >= 0.40 and cell[r["cell_id"]]["val"] >= 20],
                   key=lambda x: x["reject_rate"], reverse=True)[:40]

    # ================= M5/F6: deployment plan =================
    # daypart shares per active cell (its own time signature) -> (cell x daypart)
    # slots -> the shared greedy chooses K units. Identical logic to src/deploy.py.
    daypart_shares = {
        cid: {d: cnt / (cell[cid]["n"] or 1) for d, cnt in cell[cid]["dp"].items()}
        for cid in active
    }
    deploy_plan = DEPLOY.build_plan(cells_out, daypart_shares)

    # ================= M5/F7: repeat-offender watchlist =================
    plates = [{
        "plate_hash": OFF.hash_plate(p),
        "count": o["count"], "impact": o["impact"],
        "station": o["station"].most_common(1)[0][0] if o["station"] else None,
        "top_violation": None, "cells": dict(o["cells"]),
    } for p, o in off.items()]
    offenders = OFF.build_watchlist(plates, total_rows=n, total_plates=len(plate_c))

    # ================= M5/F8: booking-quality (segment baseline) =================
    tr_n = sum(a[0] for a in q_cell_tr.values())
    tr_rej = sum(a[1] for a in q_cell_tr.values())
    base_tr = tr_rej / tr_n if tr_n else 0.0
    te_n = len(q_test)
    base = (sum(t[5] for t in q_test) / te_n) if te_n else base_tr
    # train rate lookups for scoring (cell rate weighted double — strongest signal)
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
            vals.append(cr); vals.append(cr)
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

    meta = {
        "product": "Parkalore",
        "data_range": f"{base} .. {(base + timedelta(days=7*max_week))}",
        "n_rows": n,
        "n_cells": len(cell),
        "n_active_cells": len(active),
        "grid": "3-decimal ~110m",
        "forecast_unit": "cell x week",
        "model": "persistence (stdlib) - replace with LightGBM via src/",
        "chronic_cells": len(chronic),
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }

    # ---- write ----
    def dump(name, obj):
        with open(OUT / name, "w") as f:
            json.dump(obj, f, separators=(",", ":"))
        print(f"  wrote {name} ({(OUT / name).stat().st_size/1024:.0f} KB)")

    dump("meta.json", meta)
    dump("cells.json", cells_out)
    dump("backtest.json", backtest)
    dump("work_orders_structural.json", structural)
    dump("work_orders_enforcement.json", enforcement)
    dump("waste_layer.json", waste)
    dump("deploy_plan.json", deploy_plan)
    dump("offenders.json", offenders)
    dump("quality.json", quality)

    # ---- console summary ----
    ds = deploy_plan["summary"]
    osum = offenders["summary"]
    print("=" * 60)
    print(f"rows {n:,} | cells {len(cell):,} | active {len(active):,} | chronic {len(chronic)}")
    print(f"persistence@300 {backtest['metrics']['persistence@300']:.3f}  "
          f"oracle@300 {backtest['metrics']['oracle@300']:.3f}  static154 {static154:.3f}")
    print(f"structural {len(structural)} | enforcement {len(enforcement)} | waste {len(waste)}")
    print(f"M5 deploy: {len(deploy_plan['plan'])} units, "
          f"{ds['impact_captured_share']*100:.1f}% of ceiling, mix {ds['daypart_mix']}")
    print(f"M5 offenders: {osum['n_repeat']:,} repeat ({osum['repeat_volume_share']*100:.1f}% vol), "
          f"resident {osum['resident_share']*100:.0f}%, worst {osum['worst_count']}")
    print(f"M5 quality: base reject {quality['base_reject_rate']*100:.1f}%, "
          f"AUC {quality['auc']:.3f}, top driver {quality['drivers'][0]['segment'] if quality['drivers'] else '—'}")
    print("=" * 60)


if __name__ == "__main__":
    main()
