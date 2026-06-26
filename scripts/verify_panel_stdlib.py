#!/usr/bin/env python3
"""
Parkalore — M1 panel logic, implemented in the standard library only.

Purpose: this sandbox has no pandas/LightGBM, so this script (a) mirrors the
ingest+panel logic that src/ingest.py + src/panel.py will implement in pandas,
and (b) verifies the headline numbers on the REAL 298k CSV so nothing in the
pitch is hand-waved.

Run:  python3 scripts/verify_panel_stdlib.py
"""
import csv, json, sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta

CSV_PATH = "/mnt/e/flipkart gridlock data/problem 1/jan to may police violation_anonymized791b166.csv"
IST = timedelta(hours=5, minutes=30)            # UTC -> IST
NULL = "NULL"

# Decided params (mirror config.py)
GRID_DP = 3                                      # 3-decimal ~110 m grid
DAYPARTS = [(0, 6, "Early"), (6, 12, "Morning-peak"),
            (12, 17, "Midday"), (17, 22, "Evening-peak"), (22, 24, "Night")]

def daypart(h):
    for lo, hi, name in DAYPARTS:
        if lo <= h < hi:
            return name
    return "Night"

def parse_dt_ist(s):
    if not s or s == NULL:
        return None
    try:
        return datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S") + IST
    except ValueError:
        return None

def nn(v):                                       # normalise the literal 'NULL'
    return None if (v is None or v == NULL or v == "") else v

def main():
    n = 0
    hour_c = Counter(); dp_c = Counter(); dow_c = Counter()
    vio_c = Counter(); n_labels = 0; multilabel_rows = 0
    veh_c = Counter()
    cell_rows = Counter()                         # bookings per cell
    cell_weeks = defaultdict(set)                 # cell -> {week_index}
    val_c = Counter()
    plate_c = Counter()
    junction_rows = 0
    dt_min = dt_max = None
    bad_coord = bad_dt = 0

    # first pass to find the global min date (for week_index) — cheap: track as we go,
    # then recompute week_index relative to it in a single streamed structure.
    rows = []  # we keep (cell, week_anchor_date) lightweight tuples for week indexing
    with open(CSV_PATH, newline="", encoding="utf-8", errors="replace") as f:
        r = csv.DictReader(f)
        for row in r:
            n += 1
            dt = parse_dt_ist(row.get("created_datetime"))
            if dt is None:
                bad_dt += 1
                continue
            if dt_min is None or dt < dt_min: dt_min = dt
            if dt_max is None or dt > dt_max: dt_max = dt

            hour_c[dt.hour] += 1
            dp_c[daypart(dt.hour)] += 1
            dow_c[dt.weekday()] += 1            # 0=Mon .. 6=Sun

            # violation multi-label
            vt = nn(row.get("violation_type"))
            labels = []
            if vt:
                try:
                    labels = json.loads(vt)
                except json.JSONDecodeError:
                    labels = []
            if labels:
                n_labels += len(labels)
                if len(labels) > 1: multilabel_rows += 1
                for L in labels: vio_c[L] += 1

            # vehicle: prefer updated_vehicle_type
            veh = nn(row.get("updated_vehicle_type")) or nn(row.get("vehicle_type")) or "UNKNOWN"
            veh_c[veh] += 1

            # cell (3-dp grid)
            try:
                lat = round(float(row["latitude"]), GRID_DP)
                lng = round(float(row["longitude"]), GRID_DP)
                cell = f"{lat:.3f}_{lng:.3f}"
            except (ValueError, KeyError):
                bad_coord += 1
                cell = None

            # validation
            val_c[(nn(row.get("validation_status")) or "pending").lower()] += 1

            # repeat offender
            plate = nn(row.get("vehicle_number"))
            if plate: plate_c[plate] += 1

            # junction tagged?
            j = nn(row.get("junction_name"))
            if j and j != "No Junction": junction_rows += 1

            if cell is not None:
                rows.append((cell, dt.date()))

    # week index relative to global min date
    base = dt_min.date()
    for cell, d in rows:
        wk = (d - base).days // 7
        cell_rows[cell] += 1
        cell_weeks[cell].add(wk)

    # ---- concentration ----
    counts = sorted(cell_rows.values(), reverse=True)
    total_cell_rows = sum(counts)
    n_cells = len(counts)
    def top_share(p):
        k = max(1, int(round(n_cells * p)))
        return k, sum(counts[:k]) / total_cell_rows * 100
    # ---- active-cell filter (>=2 distinct weeks) ----
    active = [c for c, wks in cell_weeks.items() if len(wks) >= 2]
    active_rows = sum(cell_rows[c] for c in active)
    # ---- repeat offenders ----
    repeat_plates = [p for p, c in plate_c.items() if c >= 2]
    repeat_vol = sum(plate_c[p] for p in repeat_plates)
    total_plate_rows = sum(plate_c.values())
    worst = plate_c.most_common(1)[0][1] if plate_c else 0

    # ================= REPORT =================
    P = print
    P("="*64); P("Parkalore — M1 panel verification (stdlib, real CSV)"); P("="*64)
    P(f"rows total ................ {n:,}")
    P(f"  unparseable datetime .... {bad_dt:,}")
    P(f"  unparseable coords ...... {bad_coord:,}")
    P(f"date range (IST) .......... {dt_min}  ->  {dt_max}")
    P(f"weeks spanned ............. {(dt_max.date()-base).days//7 + 1}")

    P("\n-- IST hour distribution (enforcement timing) --")
    am = sum(hour_c[h] for h in range(8, 14))
    eve = sum(hour_c[h] for h in range(17, 22))
    peak_h, peak_n = max(hour_c.items(), key=lambda kv: kv[1])
    P(f"  08:00-13:59 share ....... {am/n*100:5.1f}%   (expect ~49.8)")
    P(f"  17:00-21:59 share ....... {eve/n*100:5.2f}%   (expect ~0.2  = evening blind spot)")
    P(f"  peak hour ............... {peak_h}:00  ({peak_n:,})")
    P("  daypart buckets:")
    for _, _, name in DAYPARTS:
        P(f"    {name:14s} {dp_c[name]:>9,}  {dp_c[name]/n*100:5.1f}%")

    P("\n-- day of week (0=Mon..6=Sun) --")
    days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]
    for i in range(7):
        P(f"    {days[i]} {dow_c[i]:>9,}")

    P("\n-- violation sub-types (multi-label) --")
    P(f"  total labels ............ {n_labels:,}   over {n:,} rows = {n_labels/n:.3f} labels/row")
    P(f"  rows with >1 label ...... {multilabel_rows:,}  ({multilabel_rows/n*100:.1f}%)")
    for L, c in vio_c.most_common():
        P(f"    {L:32s} {c:>9,}")

    P("\n-- vehicle type (updated preferred), top 12 --")
    for v, c in veh_c.most_common(12):
        P(f"    {v:24s} {c:>9,}  {c/n*100:4.1f}%")

    P("\n-- spatial concentration (3-dp ~110m grid) --")
    P(f"  occupied cells .......... {n_cells:,}")
    for p, exp in [(0.01,"33.1"),(0.05,"63.5"),(0.10,"77.2")]:
        k, sh = top_share(p)
        P(f"  top {p*100:4.1f}% ({k:>4} cells) .... {sh:5.1f}%   (expect ~{exp})")

    P("\n-- active-cell filter (>=2 distinct weeks) --")
    P(f"  active cells ............ {len(active):,} / {n_cells:,}  ({len(active)/n_cells*100:.1f}% of cells)")
    P(f"  bookings retained ....... {active_rows:,} / {total_cell_rows:,}  ({active_rows/total_cell_rows*100:.1f}% of volume)")

    P("\n-- validation status --")
    for k, c in val_c.most_common():
        P(f"    {k:12s} {c:>9,}  {c/n*100:5.1f}%")
    appr = val_c.get("approved",0); rej = val_c.get("rejected",0)
    if appr+rej:
        P(f"  reject rate (of validated) {rej/(appr+rej)*100:.1f}%   (expect ~30)")

    P("\n-- repeat offenders --")
    P(f"  distinct plates ......... {len(plate_c):,}")
    P(f"  repeat (>=2) plates ..... {len(repeat_plates):,}  ({len(repeat_plates)/len(plate_c)*100:.1f}%)")
    P(f"  volume from repeats ..... {repeat_vol/total_plate_rows*100:.1f}%   (expect ~34)")
    P(f"  worst single plate ...... {worst} bookings")

    P("\n-- junction tagging --")
    P(f"  rows with named junction  {junction_rows:,}  ({junction_rows/n*100:.1f}%)")
    P("="*64)

if __name__ == "__main__":
    sys.exit(main())
