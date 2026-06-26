"""M7 (D1) — supply: the structural-fix / Area Parking Plan candidate generator.

For each CHRONIC cell (enforcement can't fix it — it recurs every month), diagnose the
root cause and emit a TYPED structural work-order for DULT/GBA: the prioritised,
evidence-backed Area Parking Plan candidate list Policy 2.0 has lacked since 2021.

The key advance over the old triage.recommend() is two MAP gates (from src/geo.py),
because a structural fix is a physical/supply question the violation data cannot answer:
  1. ROAD-CLASS gate — on an arterial (primary/secondary), on-street parking is barred
     (IRC); the fix is CLEAR & ENFORCE, never "add a bay".
  2. REAL LAND USE overrides the timestamp archetype — a market/retail street gets priced
     (hand to D4), a school gets a time-restriction, a residential street gets permits.

Pure cores (no pandas/network) so scripts/build_curb_stdlib.py reuses them.

Run: python3 -m src.supply   (after geo + export_json; reads cells.json + geo_context.json)
"""
from __future__ import annotations
import json
from datetime import datetime
import config as C

HEAVY_VEHICLES = {"LGV", "TEMPO", "GOODS AUTO", "PRIVATE BUS", "BUS (BMTC/KSRTC)", "LORRY", "TRUCK", "MINI BUS"}
COMMERCIAL_LU = {"market", "retail", "local_commercial", "collector_commercial"}
PROXY_ARCHE = {"office-morning", "early-clearing", "mixed"}     # the timestamp proxies we correct


def _pct(x):
    return f"{round((x or 0) * 100)}%"


def diagnose(cell, geo):
    """Root-cause -> typed intervention for one chronic cell, using the map gates.
    cell: a cells.json record. geo: its geo_context record (may be None if ungrounded)."""
    geo = geo or {}
    road = geo.get("road") or cell.get("station") or cell["cell_id"]
    rclass = geo.get("road_class")
    rgroup = geo.get("road_group", "local")
    allowed = geo.get("parking_allowed", True)
    land_use = geo.get("land_use", "local_commercial")
    fp = cell.get("footprint_mean", 0.0)
    rep = cell.get("repeat_share", 0.0)
    sev = cell.get("severity_mean", 0.0)
    topv = cell.get("top_vehicle")
    arch = cell.get("archetype")
    heavy = fp >= 2.2 or (topv in HEAVY_VEHICLES)
    mismatch = bool(arch in PROXY_ARCHE and land_use in ("market", "retail", "education"))

    # ---- the decision tree (map gates first) ----
    if not allowed:                                    # 1. arterial / major collector
        intervention = "Clear & enforce no-parking (arterial)"
        root = (f"{road} is a {rclass or 'major'} arterial — on-street parking chokes "
                f"through-traffic and IRC bars bays near its junctions. Clear it and enforce; "
                f"send demand to off-street, don't formalise a bay here.")
    elif land_use == "education":                      # 2. school / college
        intervention = "Time-restricted / no-parking zone (school hrs)"
        root = (f"Beside a school/college ({road}) — congestion peaks at pick-up/drop-off. "
                f"Time-restricted no-parking + a managed drop-off bay, not a permanent bay.")
    elif land_use in ("market", "retail"):             # 3. commercial demand -> price it
        intervention = "Paid on-street parking (Area Parking Plan)"
        root = (f"High-demand {land_use} street ({road}) — this is a management/pricing problem, "
                f"not a supply gap. Price it (DULT Policy 2.0: 1.5-3x off-street). See the pricing plan.")
    elif heavy:                                        # 4. goods / heavy vehicles
        intervention = "Loading/unloading bay (time-windowed)"
        root = (f"Goods/heavy-vehicle dominated ({topv or 'large vehicles'}) on {road} — deliveries "
                f"double-park and block the lane. A time-windowed loading bay clears the carriageway.")
    elif rgroup == "residential" and rep >= 0.4:       # 5. residential spillover
        intervention = "Resident parking permit scheme"
        root = (f"Residential street ({road}) with {_pct(rep)} repeat (largely resident) offenders — "
                f"commuter spillover. A per-street resident permit scheme reclaims the kerb for locals.")
    elif sev >= 1.8:                                   # 6. high-harm obstruction
        intervention = "Bollards / footpath protection"
        root = (f"High-severity obstruction (main-road/footpath, severity {sev:.1f}) on {road} that "
                f"ticketing keeps re-finding — physical segregation (bollards) is the durable fix.")
    else:                                              # 7. default local street
        intervention = "Designated bays + markings"
        root = (f"Local street ({road}) with sustained demand — formalise parking with marked bays "
                f"+ IRC signage so it stops sprawling and becomes enforceable.")

    evidence = [
        f"Road: {road} ({rclass or 'unknown'}, {rgroup})",
        f"Land use: {land_use}" + (f" (timestamp archetype said '{arch}' - corrected by the map)" if mismatch else ""),
        f"Chronic: top-150 every month; {int(cell.get('count', 0)):,} violations",
        f"Repeat offenders: {_pct(rep)}",
    ]
    confidence = "high" if (geo.get("road") and cell.get("klass") == "chronic") else "medium"
    return {
        "cell_id": cell["cell_id"], "lat": cell["lat"], "lng": cell["lng"],
        "station": cell.get("station"), "road": road, "road_class": rclass, "road_group": rgroup,
        "land_use": land_use, "parking_allowed": allowed, "archetype": arch,
        "archetype_corrected": mismatch,
        "count": cell.get("count", 0), "impact_score": cell.get("impact_score", 0.0),
        "footprint_mean": fp, "repeat_share": rep, "severity_mean": sev, "top_vehicle": topv,
        "intervention": intervention, "intervention_cost": C.INTERVENTION_COST.get(intervention, "-"),
        "root_cause": root, "evidence": evidence, "confidence": confidence,
    }


def build_supply_plan(cells, geo_ctx, chronic_ids=None):
    """End-to-end -> supply_fixes.json. Acts on chronic cells (structural problems)."""
    if chronic_ids is None:
        chronic_ids = [c["cell_id"] for c in cells if c.get("klass") == "chronic"]
    chronic = [c for c in cells if c["cell_id"] in set(chronic_ids)]
    plan = [diagnose(c, geo_ctx.get(c["cell_id"])) for c in chronic]
    plan.sort(key=lambda r: r["impact_score"], reverse=True)

    mix = {}
    for r in plan:
        mix[r["intervention"]] = mix.get(r["intervention"], 0) + 1
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "n_chronic": len(plan),
        "n_on_arterial": sum(1 for r in plan if not r["parking_allowed"]),
        "n_archetype_corrected": sum(1 for r in plan if r["archetype_corrected"]),
        "intervention_mix": dict(sorted(mix.items(), key=lambda kv: kv[1], reverse=True)),
        "plan": plan,
        "note": ("Area Parking Plan CANDIDATES for DULT/GBA — prioritised, evidence-backed, "
                 "map-grounded. Cost bands are labelled assumptions; final bay-level design needs "
                 "a site survey. We can't prove a fix worked retrospectively (closure data is null)."),
    }


def main():
    cells = json.load(open(C.OUTPUTS_DIR / "cells.json"))
    geo = json.load(open(C.OUTPUTS_DIR / "geo_context.json"))["context"]
    obj = build_supply_plan(cells, geo)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "supply_fixes.json", "w"), separators=(",", ":"))
    print(f"supply: {obj['n_chronic']} chronic | {obj['n_on_arterial']} on arterials (clear/enforce) | "
          f"{obj['n_archetype_corrected']} archetype corrections by map")
    print(f"supply: intervention mix {obj['intervention_mix']}")


if __name__ == "__main__":
    main()
