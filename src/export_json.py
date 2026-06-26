"""M3 — export_json: assemble outputs/*.json from the production pipeline.

Emits the SAME contract as scripts/build_outputs_stdlib.py, but powered by the
LightGBM forecast (data/cell_pred.parquet) instead of persistence. backtest.json
is written by src/backtest.py; this writes the rest + meta.

Run: python -m src.export_json   (after ingest -> panel -> backtest)
"""
from __future__ import annotations
import json
from datetime import datetime
import pandas as pd
import config as C
from src import triage as T
from src import archetypes as A
from src.impact import add_impact


def add_repeat(events: pd.DataFrame) -> pd.DataFrame:
    pc = events["plate"].value_counts(dropna=True)
    rep = set(pc[pc >= 2].index)
    return events.assign(is_repeat=events["plate"].isin(rep))


def _rec(r) -> dict:
    return {
        "cell_id": r["cell_id"], "lat": round(float(r["cell_lat"]), 3), "lng": round(float(r["cell_lng"]), 3),
        "station": r["station"], "count": int(r["count_total"]),
        "pred_pressure": round(float(r["pred_pressure"]), 3),
        "impact_score": round(float(r["impact_score"]), 3),
        "klass": r["klass"], "archetype": r["archetype"],
        "reject_rate": round(float(r["reject_rate"]), 3),
        "severity_mean": round(float(r["severity_mean"]), 3),
        "footprint_mean": round(float(r["footprint_mean"]), 3),
        "junction_share": round(float(r["junction_share"]), 3),
        "repeat_share": round(float(r["repeat_share"]), 3),
        "top_vehicle": r.get("top_vehicle"), "top_violation": r.get("top_violation"),
        "risk_rank": int(r["risk_rank"]), "impact_rank": int(r["impact_rank"]),
    }


def main():
    events = add_repeat(pd.read_parquet(C.DATA_DIR / "events.parquet"))
    cells_meta = pd.read_parquet(C.DATA_DIR / "cells_meta.parquet")
    pred = pd.read_parquet(C.DATA_DIR / "cell_pred.parquet")

    df = cells_meta[cells_meta["active"]].merge(pred, on="cell_id", how="left")
    df["pred_pressure"] = df["pred_pressure"].fillna(0.0)
    df = add_impact(df)

    chronic = T.chronic_cells(events)
    n_weeks = int(events["week_index"].max()) + 1
    hist_mean = events.groupby("cell_id").size() / n_weeks
    df["hist_mean"] = df["cell_id"].map(hist_mean).fillna(0.0)
    rising = set(df.loc[(df["pred_pressure"] > df["hist_mean"] * 1.2) & (df["pred_pressure"] >= 3),
                        "cell_id"])
    df = T.classify(df, chronic, rising)

    arche = A.assign(events)
    df = df.merge(arche[["cell_id", "archetype"]], on="cell_id", how="left")
    df["archetype"] = df["archetype"].fillna("mixed")

    topv = events.groupby("cell_id")["vehicle"].agg(
        lambda s: s.mode().iat[0] if not s.mode().empty else None)
    df["top_vehicle"] = df["cell_id"].map(topv)
    df["top_violation"] = None

    cells_out = sorted((_rec(r) for _, r in df.iterrows()), key=lambda x: x["impact_rank"])

    struc_df = df[df["cell_id"].isin(chronic)].sort_values("count_total", ascending=False)
    structural = [{**_rec(r), "recommend": T.recommend(r)} for _, r in struc_df.iterrows()]
    enforcement = [d for d in sorted(cells_out, key=lambda x: x["impact_score"], reverse=True)
                   if d["klass"] != "chronic"][:60]
    waste = [_rec(r) for _, r in T.waste_cells(df).iterrows()][:40]

    meta = {
        "product": "Parkalore", "n_rows": int(len(events)), "n_cells": int(len(cells_meta)),
        "n_active_cells": int(df["cell_id"].nunique()), "grid": "3-decimal ~110m",
        "forecast_unit": "cell x week", "model": "LightGBM (log1p) + persistence baselines",
        "chronic_cells": int(len(chronic)),
        "data_range": f"{events['date'].min()} .. {events['date'].max()}",
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }

    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    for name, obj in [("meta.json", meta), ("cells.json", cells_out),
                      ("work_orders_structural.json", structural),
                      ("work_orders_enforcement.json", enforcement),
                      ("waste_layer.json", waste)]:
        json.dump(obj, open(C.OUTPUTS_DIR / name, "w"), separators=(",", ":"))
    print(f"export: {len(cells_out)} cells | {len(structural)} structural | "
          f"{len(enforcement)} enforcement | {len(waste)} waste")


if __name__ == "__main__":
    main()
