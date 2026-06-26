"""M5 (F7) — offenders: the repeat-vehicle watchlist (resident vs roaming).

34% of all violations come from repeat plates, and ~2/3 of those repeat offenders
are FIXED-LOCATION (they re-offend within ~300 m). That split decides the remedy:

  resident  -> a fixed *local* cause (no driveway, shopfront loading, a daily
               commuter slot). Enforcement alone never clears it -> structural
               fix / resident permit / bollards at that address-cluster.
  roaming   -> a *mobile* offender working many spots. Place-based fixes miss them
               -> plate-based escalation: cumulative fines, ANPR watchlist.

Plates are HASHED (sha1, 8 hex) — we never store or display a real number.

The pure helpers (`hash_plate`, `haversine_m`, `summarise_plate`, `build_watchlist`)
are pandas-free, so scripts/build_outputs_stdlib.py calls the EXACT same
classification logic. `main()` does the per-plate aggregation with pandas.

Run: python -m src.offenders        (after ingest)
"""
from __future__ import annotations
import hashlib
import json
import math
from datetime import datetime
import config as C


def hash_plate(plate: str) -> str:
    """Anonymise a plate to a short stable token."""
    return hashlib.sha1(plate.encode("utf-8")).hexdigest()[:8]


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    """Great-circle distance in metres between two lat/lng points."""
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def summarise_plate(cells_counter: dict) -> dict:
    """Spatial fingerprint + resident/roaming class for one plate.

    Args:
        cells_counter: {(lat, lng): n_bookings} over the plate's bookings.

    "home" = the cell the plate is booked in most. A plate is RESIDENT when at
    least RESIDENT_SHARE of its bookings fall within RESIDENT_RADIUS_M of home.
    """
    total = sum(cells_counter.values()) or 1
    (home_lat, home_lng), _ = max(cells_counter.items(), key=lambda kv: kv[1])
    near, spread = 0, 0.0
    for (lat, lng), n in cells_counter.items():
        d = haversine_m(home_lat, home_lng, lat, lng)
        spread = max(spread, d)
        if d <= C.RESIDENT_RADIUS_M:
            near += n
    resident_share = near / total
    return {
        "n_cells": len(cells_counter),
        "home_lat": round(home_lat, 3),
        "home_lng": round(home_lng, 3),
        "spread_m": int(round(spread)),
        "resident_share": round(resident_share, 3),
        "kind": "resident" if resident_share >= C.RESIDENT_SHARE else "roaming",
    }


def escalation_ladder(offenders, total_rows) -> list:
    """Tier repeat offenders by violation count into an escalating intervention ladder
    (prevention: deter the source). `offenders` = enriched per-plate dicts with count+kind.

    Per tier we report how many plates and how much VOLUME they carry (addressable, not
    'prevented' — we have no outcome data), plus the resident split (resident -> permit/
    structural referral; roaming -> ANPR escalation)."""
    out = []
    for lo, hi, action, why in C.ESCALATION_TIERS:
        band = [o for o in offenders if lo <= o["count"] <= hi]
        viol = sum(o["count"] for o in band)
        resident = sum(1 for o in band if o.get("kind") == "resident")
        out.append({
            "tier": f"{lo}-{hi}" if hi < 100000 else f"{lo}+",
            "min": lo, "max": (hi if hi < 100000 else None),
            "action": action, "rationale": why,
            "n_plates": len(band),
            "violations": viol,
            "volume_share": round(viol / max(total_rows, 1), 4),
            "resident_share": round(resident / max(len(band), 1), 3),
        })
    return out


def build_watchlist(plates, total_rows, total_plates, top_n=C.OFFENDER_TOP_N) -> dict:
    """Assemble the offenders.json object.

    Args:
        plates: list of per-repeat-plate dicts, each:
            {plate_hash, count, impact, station, top_violation, cells:{(lat,lng):n}}
        total_rows:   total violations in the dataset (for volume share).
        total_plates: total distinct plates (for the repeat share).
    """
    enriched = []
    for p in plates:
        enriched.append({
            "plate_hash": p["plate_hash"],
            "count": int(p["count"]),
            "impact": round(p["impact"], 2),
            "station": p.get("station"),
            "top_violation": p.get("top_violation"),
            **summarise_plate(p["cells"]),
        })
    enriched.sort(key=lambda r: r["impact"], reverse=True)

    repeat_volume = sum(p["count"] for p in plates)
    n_resident = sum(1 for r in enriched if r["kind"] == "resident")
    summary = {
        "n_plates": int(total_plates),
        "n_repeat": len(plates),
        "repeat_plate_share": round(len(plates) / max(total_plates, 1), 3),
        "repeat_volume_share": round(repeat_volume / max(total_rows, 1), 3),
        "resident_share": round(n_resident / max(len(plates), 1), 3),
        "worst_count": max((p["count"] for p in plates), default=0),
        "radius_m": C.RESIDENT_RADIUS_M,
    }
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "summary": summary,
        "escalation_ladder": escalation_ladder(enriched, total_rows),
        "watchlist": enriched[:top_n],
    }


def main():
    import pandas as pd

    events = pd.read_parquet(C.DATA_DIR / "events.parquet")

    pc = events["plate"].value_counts(dropna=True)
    total_plates = int(pc.size)
    repeat_ids = set(pc[pc >= 2].index)
    rep = events[events["plate"].isin(repeat_ids)].copy()

    # per-booking impact = severity x footprint x junction blend (in-dataset)
    junc_mult = rep["junction_named"].map({True: C.JUNCTION_FACTOR, False: 1.0})
    rep["impact_row"] = rep["max_severity"] * rep["footprint_w"] * junc_mult

    plates = []
    for plate, g in rep.groupby("plate", sort=False):
        cells: dict = {}
        for lat, lng in zip(g["cell_lat"], g["cell_lng"]):
            key = (round(float(lat), 3), round(float(lng), 3))
            cells[key] = cells.get(key, 0) + 1
        st = g["police_station"].mode()
        plates.append({
            "plate_hash": hash_plate(str(plate)),
            "count": int(len(g)),
            "impact": float(g["impact_row"].sum()),
            "station": st.iat[0] if not st.empty else None,
            "top_violation": None,
            "cells": cells,
        })

    obj = build_watchlist(plates, total_rows=len(events), total_plates=total_plates)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "offenders.json", "w"), separators=(",", ":"))
    s = obj["summary"]
    print(f"offenders: {s['n_repeat']:,} repeat plates "
          f"({s['repeat_volume_share'] * 100:.1f}% of volume) | "
          f"resident {s['resident_share'] * 100:.0f}% | worst {s['worst_count']}")


if __name__ == "__main__":
    main()
