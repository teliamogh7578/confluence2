# ASTraM-PARK — build targets
.PHONY: help verify outputs ingest panel backtest pipeline smoke sync-web web-install web-dev web-build clean _omp
PY ?= python

# --- OpenMP for LightGBM ---------------------------------------------------
# If the system lacks libgomp1, borrow scikit-learn's vendored copy from the venv.
# (On a normal machine this is a no-op; or `sudo apt install -y libgomp1`.)
OMP_DIR := $(shell ls -d $(CURDIR)/.venv/lib/python*/site-packages/scikit_learn.libs 2>/dev/null | head -1)
export LD_LIBRARY_PATH := $(OMP_DIR):$(LD_LIBRARY_PATH)

_omp:
	@if [ -n "$(OMP_DIR)" ] && [ ! -e "$(OMP_DIR)/libgomp.so.1" ]; then \
	  ln -sf "$$(cd '$(OMP_DIR)' && ls libgomp-*.so* | head -1)" "$(OMP_DIR)/libgomp.so.1" && \
	  echo "linked libgomp.so.1 in venv"; fi

help:
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  %-14s %s\n",$$1,$$2}'

verify:        ## stdlib check on the real CSV (no deps; runs anywhere)
	python3 scripts/verify_panel_stdlib.py

outputs:       ## stdlib reference pipeline -> outputs/*.json (no deps)
	python3 scripts/build_outputs_stdlib.py
	cp outputs/*.json web/public/data/

smoke: _omp    ## [needs venv] run the production pipeline on synthetic data (verify code)
	$(PY) scripts/smoke_test.py

ingest:        ## [needs venv] CSV -> tidy events parquet
	$(PY) -m src.ingest

panel:         ## [needs venv] events -> cell x week panel
	$(PY) -m src.panel

backtest: _omp ## [needs venv] LightGBM forecast + baselines + lift
	$(PY) -m src.backtest

pipeline: _omp ## [needs venv] full LightGBM pipeline -> outputs/*.json -> web app
	$(PY) -m src.ingest && $(PY) -m src.panel && $(PY) -m src.backtest && $(PY) -m src.export_json
	cp outputs/*.json web/public/data/

sync-web:      ## copy outputs/*.json into the web app's public/data
	cp outputs/*.json web/public/data/

web-install:   ## install web app deps
	cd web && npm install

web-dev:       ## run web app locally (http://localhost:3000)
	cd web && npm run dev

web-build:     ## static-export the web app for Vercel
	cd web && npm run build

clean:
	rm -rf data/*.parquet outputs/*.json web/.next web/out
