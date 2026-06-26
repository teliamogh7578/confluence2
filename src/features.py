"""M2 — features: leakage-safe feature matrix from the cell x week panel.

Lag features use only data <= week-1 (via groupby shift) so the backtest cannot
peek at the future. Cell-character ("profile") features are computed by the caller
on the TRAINING window only (see backtest.py) and joined here.
"""
from __future__ import annotations
import pandas as pd

LAG_FEATURES = ["lag_1w", "lag_2w", "lag_4w_mean", "lag_8w_mean",
                "slope_4w", "momentum", "weeks_seen", "cum_prior"]
PROFILE_FEATURES = ["severity_mean", "footprint_mean", "junction_share",
                    "repeat_share", "reject_rate",
                    "sig_Early", "sig_Morning-peak", "sig_Midday",
                    "sig_Evening-peak", "sig_weekend"]
CAL_FEATURES = ["week_index"]
CAT_FEATURES = ["station"]
FEATURES = LAG_FEATURES + PROFILE_FEATURES + CAL_FEATURES + CAT_FEATURES


def add_lags(panel: pd.DataFrame) -> pd.DataFrame:
    p = panel.sort_values(["cell_id", "week_index"]).copy()
    cnt = p.groupby("cell_id")["count"]
    s = cnt.shift(1)
    p["lag_1w"] = s
    p["lag_2w"] = cnt.shift(2)
    roll4 = s.groupby(p["cell_id"]).rolling(4, min_periods=1).mean().reset_index(level=0, drop=True)
    roll8 = s.groupby(p["cell_id"]).rolling(8, min_periods=1).mean().reset_index(level=0, drop=True)
    p["lag_4w_mean"] = roll4
    p["lag_8w_mean"] = roll8
    p["slope_4w"] = s - cnt.shift(4)
    p["momentum"] = s / (roll4 + 1e-6)
    p["weeks_seen"] = p["week_index"] - p.groupby("cell_id")["week_index"].transform("min")
    p["cum_prior"] = s.groupby(p["cell_id"]).cumsum()
    return p


def build_matrix(panel_lagged: pd.DataFrame, profile: pd.DataFrame) -> pd.DataFrame:
    # keep only the time-series cols from the panel; the per-week mixes (severity_mean,
    # junction_share, ...) collide with the training-window profile AND would leak the
    # target week, so they are dropped — the leakage-safe profile supplies those.
    base = panel_lagged[["cell_id", "week_index", "count"] + LAG_FEATURES]
    df = base.merge(profile, on="cell_id", how="left")
    for col in LAG_FEATURES:
        df[col] = df[col].fillna(0.0)
    for col in PROFILE_FEATURES:
        if col in df:
            df[col] = df[col].fillna(0.0)
    return df
