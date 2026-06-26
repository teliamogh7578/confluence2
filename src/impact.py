"""M3 — ImpactScore: rank by traffic harm, not ticket count.

impact = predicted_pressure x severity_mean x footprint_mean x junction_blend
All inputs are in-dataset (violation taxonomy, vehicle footprint, junction tag);
weights live in config.py (calibrated from research). Reject-rate is deliberately
NOT a factor — process quality != congestion harm.
"""
from __future__ import annotations
import pandas as pd
import config as C


def add_impact(cells: pd.DataFrame) -> pd.DataFrame:
    out = cells.copy()
    out["impact_profile"] = (
        out["severity_mean"] * out["footprint_mean"]
        * (1 + (C.JUNCTION_FACTOR - 1) * out["junction_share"])
    )
    out["impact_score"] = out["pred_pressure"] * out["impact_profile"]
    out["risk_rank"] = out["pred_pressure"].rank(ascending=False, method="first").astype(int)
    out["impact_rank"] = out["impact_score"].rank(ascending=False, method="first").astype(int)
    return out
