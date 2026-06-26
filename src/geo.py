"""M7 — geo: geographic grounding of cells against the real Bengaluru map.

The violation dataset is all DEMAND-side (where/when/what violates). A structural
recommendation (bay vs bollard vs paid-parking vs clear-the-arterial) is a SUPPLY /
physical question the data cannot answer. This module attaches the missing physical
context to each cell from OpenStreetMap (FREE/OPEN — not a paid/keyed API):

    road_name, road_class (OSM highway type), road_group + criticality + whether
    on-street parking is even legal there, and the real LAND USE (market / education /
    retail / residential ...) which OVERRIDES the timestamp-derived archetype proxy.

Two fetch paths:
  - fetch_nominatim()  — reverse-geocode one point (works in the sandbox, ~1 req/s).
  - fetch_overpass_pois() — nearby POIs for precise land use (best-effort; the public
    Overpass instance is often busy → graceful fallback to name-keyword classification).
  - from_osm_extract()  — PRODUCTION path: spatial-join against a local Geofabrik OSM
    extract with geopandas (no rate limit, reproducible, offline). Stubbed/documented;
    Ankush runs it for all 5,353 cells. The sandbox enriches the curb working-set only.

Pure cores (classify_road / classify_landuse / geo_record) take plain values so the
stdlib curb builder reuses them. Mirrors the project's pure-core + stdlib pattern.

Run: python3 -m src.geo        (network: Nominatim; writes outputs/geo_context.json)
"""
from __future__ import annotations
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime
import config as C

WORKING_SET_TOP_IMPACT = 90    # non-chronic cells (by impact) to also ground, for D4 pricing


# --------------------------------------------------------------------------- #
#  Pure classification cores (no network, no pandas)
# --------------------------------------------------------------------------- #
def classify_road(highway_type):
    """OSM highway type -> (group, criticality_rank, on_street_parking_allowed)."""
    if not highway_type:
        return C.DEFAULT_ROAD_CLASS
    return C.ROAD_CLASS.get(str(highway_type).lower(), C.DEFAULT_ROAD_CLASS)


def classify_landuse(name, area, road_group, poi_tags=None):
    """Infer land use from POI tags + place names (keyword scan), falling back to the
    road group. The map is ground truth; this is what corrects the archetype proxy."""
    hay = " ".join(str(x).lower() for x in (name or "", area or "",
                                            " ".join(poi_tags or [])) if x)
    for kw, label in C.LANDUSE_KEYWORDS:
        if kw in hay:
            return label
    return C.LANDUSE_BY_GROUP.get(road_group, "local_commercial")


def geo_record(raw):
    """Merge a raw fetch ({road, highway, area, poi_tags?}) into the geo_context record."""
    group, rank, allowed = classify_road(raw.get("highway"))
    land_use = classify_landuse(raw.get("road"), raw.get("area"), group, raw.get("poi_tags"))
    return {
        "road": raw.get("road"), "road_class": raw.get("highway"),
        "road_group": group, "criticality": rank, "parking_allowed": allowed,
        "area": raw.get("area"), "land_use": land_use,
        "poi_tags": raw.get("poi_tags") or [], "source": raw.get("source", "nominatim"),
    }


# --------------------------------------------------------------------------- #
#  Fetchers (network)
# --------------------------------------------------------------------------- #
def fetch_nominatim(lat, lng, timeout=15):
    url = C.NOMINATIM_URL + "?" + urllib.parse.urlencode(
        {"format": "json", "lat": lat, "lon": lng, "zoom": 17, "addressdetails": 1})
    req = urllib.request.Request(url, headers={"User-Agent": C.GEO_USER_AGENT})
    d = json.load(urllib.request.urlopen(req, timeout=timeout))
    a = d.get("address", {})
    return {
        "road": d.get("name") or a.get("road"),
        "highway": d.get("type") if d.get("class") == "highway" else None,
        "area": a.get("neighbourhood") or a.get("suburb") or a.get("quarter") or a.get("city_district"),
        "source": "nominatim",
    }


def fetch_overpass_pois(lat, lng, radius=80, timeout=20):
    """Best-effort nearby POIs for land use. Public Overpass is often busy -> [] on failure."""
    q = (f"[out:json][timeout:{timeout}];("
         f"node(around:{radius},{lat},{lng})[amenity];"
         f"node(around:{radius},{lat},{lng})[shop];"
         f"way(around:{radius},{lat},{lng})[landuse];);out tags 40;")
    try:
        req = urllib.request.Request(C.OVERPASS_URL, data=urllib.parse.urlencode({"data": q}).encode(),
                                     headers={"User-Agent": C.GEO_USER_AGENT})
        d = json.load(urllib.request.urlopen(req, timeout=timeout + 5))
        tags = []
        for el in d.get("elements", []):
            t = el.get("tags", {})
            for k in ("amenity", "shop", "landuse"):
                if t.get(k):
                    tags.append(f"{k}={t[k]}")
        return tags
    except Exception:
        return []


def from_osm_extract(cells, extract_path):  # pragma: no cover - production path
    """PRODUCTION: spatial-join all cells against a local Geofabrik OSM extract using
    geopandas (no rate limit, offline, reproducible). Ankush runs this for all cells.

        import geopandas as gpd
        roads = gpd.read_file(extract_path, layer="lines")        # highway lines
        pois  = gpd.read_file(extract_path, layer="points")       # amenity/shop
        pts   = gpd.GeoDataFrame(cells, geometry=gpd.points_from_xy(lng, lat), crs=4326)
        # nearest road (gpd.sjoin_nearest) -> highway tag; POIs within R metres -> tags
        # then geo_record(...) per cell exactly as the Nominatim path does.
    """
    raise NotImplementedError("Run with a local OSM extract + geopandas on the venv.")


# --------------------------------------------------------------------------- #
#  Build the geo context for the curb working-set (chronic + top-impact)
# --------------------------------------------------------------------------- #
def working_set(cells, chronic_ids):
    """Cells the curb engine acts on: all chronic + the top-impact non-chronic (for D4)."""
    ids = set(chronic_ids)
    extra = sorted((c for c in cells if c["cell_id"] not in ids),
                   key=lambda c: c.get("impact_score", 0), reverse=True)[:WORKING_SET_TOP_IMPACT]
    keep = ids | {c["cell_id"] for c in extra}
    return [c for c in cells if c["cell_id"] in keep]


def build_geo_context(cells, use_overpass=True, sleep=1.1, cache=None):
    """Enrich each cell with a geo_record (Nominatim + optional Overpass), with a
    persistent cache so reruns are instant and the set can be grown incrementally."""
    cache = cache if cache is not None else {}
    out = {}
    for i, c in enumerate(cells):
        cid = c["cell_id"]
        if cid in cache:
            out[cid] = cache[cid]
            continue
        try:
            raw = fetch_nominatim(c["lat"], c["lng"])
        except Exception as e:
            raw = {"road": None, "highway": None, "area": None, "source": f"error:{str(e)[:30]}"}
        if use_overpass:
            raw["poi_tags"] = fetch_overpass_pois(c["lat"], c["lng"])
        rec = geo_record(raw)
        rec["cell_id"] = cid
        out[cid] = rec
        cache[cid] = rec
        time.sleep(sleep)            # respect Nominatim ~1 req/s policy
    return out


def main():
    cells = json.load(open(C.OUTPUTS_DIR / "cells.json"))
    chronic_ids = [c["cell_id"] for c in cells if c.get("klass") == "chronic"]
    ws = working_set(cells, chronic_ids)
    cache = {}
    if C.GEO_CACHE.exists():
        try:
            cache = json.load(open(C.GEO_CACHE))
        except Exception:
            cache = {}
    # Sandbox = Nominatim-only (Overpass public instance is flaky + per-call 20s timeouts
    # would make this ~50min). Land use is inferred from geocoder place names; PRODUCTION
    # adds Overpass POIs / the local OSM extract for precision.
    print(f"geo: grounding {len(ws)} cells ({len(chronic_ids)} chronic + top-impact), "
          f"{len(cache)} cached [Nominatim-only]")
    geo = build_geo_context(ws, use_overpass=False, cache=cache)
    C.DATA_DIR.mkdir(exist_ok=True)
    json.dump(cache, open(C.GEO_CACHE, "w"))
    obj = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "n_cells": len(geo), "source": "OSM via Nominatim + Overpass (working-set); "
        "production = local Geofabrik extract + geopandas for all cells",
        "context": geo,
    }
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "geo_context.json", "w"), separators=(",", ":"))
    # summary
    from collections import Counter
    lu = Counter(r["land_use"] for r in geo.values())
    rg = Counter(r["road_group"] for r in geo.values())
    arterial = sum(1 for r in geo.values() if not r["parking_allowed"])
    print(f"geo: land_use {dict(lu)}")
    print(f"geo: road_group {dict(rg)} | {arterial} cells on arterials (on-street parking barred)")


if __name__ == "__main__":
    main()
