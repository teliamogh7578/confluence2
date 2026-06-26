#!/usr/bin/env bash
# Parkalore — run the full pipeline (no `make` needed).
#   ingest -> panel -> backtest -> export_json
#     -> deploy/offenders/quality (M5) -> bias/routing (M6)
#     -> geo/supply/pricing (M7 curb engine) -> sync outputs/*.json to web app
# Usage:  ./run_pipeline.sh            (uses ./.venv)
#         PY=python ./run_pipeline.sh  (use an active venv's python)
# Note: the M7 `geo` step uses Nominatim (network, ~3 min, working-set only);
#       for production swap in the local OSM extract path (src/geo.from_osm_extract).
set -euo pipefail
cd "$(dirname "$0")"
PY="${PY:-.venv/bin/python}"

# --- OpenMP for LightGBM: use scikit-learn's vendored libgomp if the system lacks libgomp1
OMP_DIR="$(ls -d "$PWD"/.venv/lib/python*/site-packages/scikit_learn.libs 2>/dev/null | head -1 || true)"
if [ -n "$OMP_DIR" ]; then
  if [ ! -e "$OMP_DIR/libgomp.so.1" ]; then
    ln -sf "$(cd "$OMP_DIR" && ls libgomp-*.so* | head -1)" "$OMP_DIR/libgomp.so.1"
  fi
  export LD_LIBRARY_PATH="$OMP_DIR:${LD_LIBRARY_PATH:-}"
fi

echo ">> ingest";    "$PY" -m src.ingest
echo ">> panel";     "$PY" -m src.panel
echo ">> backtest";  "$PY" -m src.backtest
echo ">> export";    "$PY" -m src.export_json
echo ">> deploy";    "$PY" -m src.deploy        # M5/F6 — reads outputs/cells.json
echo ">> offenders"; "$PY" -m src.offenders     # M5/F7
echo ">> quality";   "$PY" -m src.quality       # M5/F8 (LightGBM AUC)
echo ">> bias";      "$PY" -m src.bias          # M6/F9 — reads outputs/cells.json
echo ">> routing";   "$PY" -m src.routing       # M6   — reads outputs/deploy_plan.json
echo ">> geo";       "$PY" -m src.geo           # M7   — OSM grounding (Nominatim; prod=local extract)
echo ">> supply";    "$PY" -m src.supply        # M7/D1 — Area Parking Plan candidates
echo ">> pricing";   "$PY" -m src.pricing       # M7/D4 — paid-parking revenue
mkdir -p web/public/data && cp outputs/*.json web/public/data/
echo ">> done — outputs/*.json updated and synced to web/public/data/"
