"""M7 (D4) — pricing: where to introduce paid on-street parking, and the revenue
currently left on the table. Operationalises the demand-based pricing DULT Parking
Policy 2.0 mandates but that no Indian city actually runs yet (greenfield).

A cell is PRICEABLE when the map says on-street parking is allowed (not an arterial)
AND the land use is commercial (market/retail/local-commercial). Education and pure
residential are excluded (they get D1 interventions instead).

EVERY revenue number is a LABELLED ASSUMPTION (no price/occupancy/dwell/turnover exists
in the data). The model, all knobs in config.py:
    events/day   = cell.count / STUDY_DAYS * evening_uplift          (count = enforcement-biased -> a FLOOR)
    paid/day     = events/day * conversion
    session_fee  = price_per_hour[veh] * assumed_dwell[veh]
    revenue/yr   = paid/day * session_fee * operating_days
    left_on_table= revenue/yr   (current collection on these streets ~ 0)
Pricing recommendation follows SFpark: start at the tariff, then adjust in small steps
toward ~85% occupancy. We surface the rule; we don't claim a measured occupancy.

Pure cores (no pandas/network). Run: python3 -m src.pricing  (after geo + export_json).
"""
from __future__ import annotations
import json
from datetime import datetime
import config as C

PRICEABLE_LU = {"market", "retail", "local_commercial", "collector_commercial"}


def _veh_class(top_vehicle, footprint_mean):
    """Map the cell's dominant vehicle to a price/dwell class."""
    if top_vehicle and top_vehicle in C.VEHICLE_FOOTPRINT:
        return C.VEHICLE_FOOTPRINT[top_vehicle][0]
    fp = footprint_mean or 1.5
    if fp >= 3.5:
        return "bus_lorry"
    if fp >= 2.6:
        return "lgv_tempo"
    if fp >= 1.6:
        return "car"
    return "two_wheeler"


def is_priceable(geo):
    geo = geo or {}
    return bool(geo.get("parking_allowed", True)) and geo.get("land_use") in PRICEABLE_LU


def session_fee(price, dwell):
    """Fee for one paid session: base rate for the first hour, escalated beyond it
    (DULT Policy 2.0 mandates fee escalation in busy commercial areas)."""
    return price * min(dwell, 1.0) + price * C.PRICING_ESCALATION * max(dwell - 1.0, 0.0)


def estimate(cell, geo):
    """Revenue estimate for one priceable cell. All multipliers are config assumptions."""
    veh = _veh_class(cell.get("top_vehicle"), cell.get("footprint_mean"))
    price = C.PRICE_PER_HOUR.get(veh, C.PRICE_PER_HOUR["other"])
    dwell = C.ASSUMED_DWELL_HR.get(veh, C.ASSUMED_DWELL_HR["other"])
    events_day = (cell.get("count", 0) / C.STUDY_DAYS) * C.PRICING_EVENING_UPLIFT
    paid_day = events_day * C.PRICING_CONVERSION
    sess_fee = session_fee(price, dwell)
    revenue_year = paid_day * sess_fee * C.PRICING_OPERATING_DAYS
    geo = geo or {}
    return {
        "cell_id": cell["cell_id"], "lat": cell["lat"], "lng": cell["lng"],
        "station": cell.get("station"), "road": geo.get("road") or cell.get("station"),
        "road_class": geo.get("road_class"), "land_use": geo.get("land_use"),
        "vehicle_class": veh, "recommended_price_per_hr": price, "assumed_dwell_hr": dwell,
        "est_events_per_day": round(events_day, 1), "est_paid_sessions_per_day": round(paid_day, 1),
        "session_fee": round(sess_fee, 1),
        "revenue_potential_year": round(revenue_year),
        "revenue_left_on_table": round(revenue_year),       # current collection ~ 0
        "impact_score": cell.get("impact_score", 0.0), "count": cell.get("count", 0),
    }


def build_pricing_plan(cells, geo_ctx):
    """End-to-end -> pricing_plan.json over the grounded, priceable cells."""
    rows = [estimate(c, geo_ctx.get(c["cell_id"]))
            for c in cells if c["cell_id"] in geo_ctx and is_priceable(geo_ctx.get(c["cell_id"]))]
    rows.sort(key=lambda r: r["revenue_potential_year"], reverse=True)
    total = sum(r["revenue_potential_year"] for r in rows)
    # per-zone (police-station) rollup
    zone = {}
    for r in rows:
        z = r["station"] or "-"
        zone[z] = zone.get(z, 0) + r["revenue_potential_year"]
    by_zone = sorted(({"zone": z, "revenue_year": v} for z, v in zone.items()),
                     key=lambda d: d["revenue_year"], reverse=True)

    # Demand-managed price response (SFpark logic): raising the tariff by m x scales
    # revenue by m^(1+e) and retains m^e of demand (the rest is priced off the curb =
    # congestion relief). e = elasticity prior; inelastic (|e|<1) so revenue rises with
    # price while occupancy falls toward the ~85% target. Honest: e is a labelled prior.
    e = C.PRICING_ELASTICITY
    price_response = [{
        "mult": m,
        "revenue_year": round(total * (m ** (1 + e))),
        "demand_retained": round(m ** e, 3),
        "curb_freed": round(1 - m ** e, 3),
    } for m in C.PRICE_RESPONSE_GRID]

    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "n_priceable": len(rows),
        "total_revenue_left_on_table_year": round(total),
        "target_occupancy": C.PRICING_TARGET_OCCUPANCY,
        "adjustment_rule": ("SFpark-style: start at the tariff, then +/- Rs5/hr every ~6-8 weeks "
                            f"toward {int(C.PRICING_TARGET_OCCUPANCY*100)}% occupancy (>target raise, <target lower)."),
        "assumptions": {
            "price_per_hr_inr": C.PRICE_PER_HOUR, "assumed_dwell_hr": C.ASSUMED_DWELL_HR,
            "conversion_rate": C.PRICING_CONVERSION, "evening_undercount_uplift": C.PRICING_EVENING_UPLIFT,
            "elasticity_prior": C.PRICING_ELASTICITY, "escalation_beyond_1hr": C.PRICING_ESCALATION,
            "operating_days_per_year": C.PRICING_OPERATING_DAYS,
            "study_days": C.STUDY_DAYS,
            "tariff_basis": "GBA live 2025 CBD pay-&-park rates (Rs15/hr 2W, Rs30/hr car)",
        },
        "by_zone": by_zone,
        "price_response": price_response,
        "by_zone_note": "Annual potential at the base DULT tariff (1x).",
        "plan": rows,
        "note": ("PLANNING ESTIMATE, not measured revenue. Built bottom-up from labelled assumptions "
                 "(no price/occupancy/dwell exists in the data). Counts are enforcement-biased -> this is "
                 "a FLOOR, especially for the evening blind spot. Frame as availability + compliance + "
                 "own-revenue, not a revenue grab (SFpark average prices actually fell)."),
    }


def main():
    cells = json.load(open(C.OUTPUTS_DIR / "cells.json"))
    geo = json.load(open(C.OUTPUTS_DIR / "geo_context.json"))["context"]
    obj = build_pricing_plan(cells, geo)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "pricing_plan.json", "w"), separators=(",", ":"))
    print(f"pricing: {obj['n_priceable']} priceable cells | "
          f"Rs {obj['total_revenue_left_on_table_year']:,}/yr left on the table (estimate) | "
          f"top zone {obj['by_zone'][0]['zone'] if obj['by_zone'] else '-'}")


if __name__ == "__main__":
    main()
