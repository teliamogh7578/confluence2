"""M6 — routing: sequence the K=10 deploy plan into an actual fleet route.

src/deploy.py decides WHICH cells to cover and in which shift. This decides the
ORDER a dispatch crew visits them in, so the deployment board can hand out a real
route sheet, not just a set of pins. We solve a small open-path TSP over the plan
stops: nearest-neighbour construction from the highest-impact stop, then 2-opt
improvement, minimising total travel distance.

DISTANCE: great-circle (haversine) between cell centroids. We deliberately do NOT
pull a road-network / travel-time API — the prototype is dataset-only and free.
Production swaps `haversine_km` for an OSRM/Valhalla matrix; the sequencing logic
is unchanged. `est_minutes` divides total km by an assumed average fleet speed
(config.FLEET_AVG_KMH) and is LABELLED as an estimate in the UI.

DESIGN: pure python (no pandas) so scripts/build_m6_stdlib.py verifies it on the
real plan in the sandbox; main() just does file I/O. Mirrors src/deploy.py.

Run: python -m src.routing       (after deploy; reads outputs/deploy_plan.json)
"""
from __future__ import annotations
import json
import math
from datetime import datetime
import config as C

EARTH_KM = 6371.0088


# --------------------------------------------------------------------------- #
#  Geometry + open-path TSP heuristic  (pure)
# --------------------------------------------------------------------------- #
def haversine_km(a, b) -> float:
    """Great-circle km between two (lat, lng) points."""
    lat1, lng1 = math.radians(a[0]), math.radians(a[1])
    lat2, lng2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(h))


def path_km(order, pts) -> float:
    """Total length of an OPEN path visiting pts in `order` (no return leg)."""
    return sum(haversine_km(pts[order[i]], pts[order[i + 1]]) for i in range(len(order) - 1))


def nearest_neighbour(pts, start=0) -> list:
    """Greedy NN ordering of point indices, beginning at `start`."""
    n = len(pts)
    unseen = set(range(n))
    unseen.discard(start)
    order = [start]
    cur = start
    while unseen:
        nxt = min(unseen, key=lambda j: haversine_km(pts[cur], pts[j]))
        order.append(nxt)
        unseen.discard(nxt)
        cur = nxt
    return order


def two_opt(order, pts) -> list:
    """2-opt local search on an open path: reverse segments while it shortens the
    route. Keeps the first stop fixed (the dispatch start). O(n^2) per sweep — fine
    for a K=10 fleet."""
    best = order[:]
    improved = True
    while improved:
        improved = False
        for i in range(1, len(best) - 1):
            for k in range(i + 1, len(best)):
                cand = best[:i] + best[i:k + 1][::-1] + best[k + 1:]
                if path_km(cand, pts) + 1e-9 < path_km(best, pts):
                    best = cand
                    improved = True
    return best


# --------------------------------------------------------------------------- #
#  Build the route object from a deploy plan
# --------------------------------------------------------------------------- #
def build_route(deploy_plan: dict, avg_kmh: float = None) -> dict:
    """deploy_plan.json -> route.json.

    Start at the highest-impact unit (deploy_plan['plan'] is impact-sorted, so
    index 0), NN + 2-opt over haversine distance, annotate per-leg and cumulative km.
    """
    avg_kmh = avg_kmh or C.FLEET_AVG_KMH
    plan = deploy_plan.get("plan", [])
    if not plan:
        return {"stops": [], "total_km": 0.0, "est_minutes": 0,
                "method": "haversine NN + 2-opt", "avg_kmh": avg_kmh,
                "generated_at": datetime.now().isoformat(timespec="seconds"),
                "note": "no deployment plan to route"}

    pts = [(u["lat"], u["lng"]) for u in plan]
    order = two_opt(nearest_neighbour(pts, start=0), pts)

    stops, cum = [], 0.0
    for pos, idx in enumerate(order):
        u = plan[idx]
        leg = 0.0 if pos == 0 else haversine_km(pts[order[pos - 1]], pts[idx])
        cum += leg
        stops.append({
            "order": pos + 1,
            "unit": u["unit"], "cell_id": u["cell_id"],
            "station": u.get("station"), "daypart": u.get("daypart"),
            "klass": u.get("klass"),
            "lat": u["lat"], "lng": u["lng"],
            "expected_impact": u.get("expected_impact"),
            "leg_km": round(leg, 2), "cum_km": round(cum, 2),
        })
    total = round(cum, 2)
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "stops": stops,
        "total_km": total,
        "est_minutes": round(total / avg_kmh * 60),
        "avg_kmh": avg_kmh,
        "method": "haversine NN + 2-opt (open path)",
        "note": ("Straight-line (great-circle) distance between zone centroids; "
                 "production swaps in road-network travel times. Drive-time is an "
                 f"estimate at {avg_kmh} km/h average fleet speed in city traffic."),
    }


# --------------------------------------------------------------------------- #
#  Production entry point
# --------------------------------------------------------------------------- #
def main():
    deploy_plan = json.load(open(C.OUTPUTS_DIR / "deploy_plan.json"))
    obj = build_route(deploy_plan)
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "route.json", "w"), separators=(",", ":"))
    print(f"routing: {len(obj['stops'])} stops | {obj['total_km']} km | "
          f"~{obj['est_minutes']} min @ {obj['avg_kmh']} km/h | {obj['method']}")


if __name__ == "__main__":
    main()
