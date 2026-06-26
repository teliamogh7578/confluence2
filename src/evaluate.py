"""R1 — evaluate: rolling-origin backtest harness with confidence intervals.

Generalises the single-split backtest.py into a rolling-origin (expanding-window)
evaluation, so every modelling / metric change carries a mean +/- 95% CI across
many held-out weeks instead of one lucky-or-unlucky number.

It is also the INSTRUMENT for the ImpactScore revamp. We define, per cell x week,
the REALISED congestion-harm ground truth at the EVENT level (no product-of-means):

    realised_harm(cell, week) = sum over that cell-week's events of
        severity_i * footprint_i * (JUNCTION_FACTOR if junction_named else 1)

Then any ImpactScore variant is just a *ranking* of cells, scored by how much of the
next week's realised harm its top-N cells capture. That turns "v2 beats v1" into a
falsifiable, CI-backed claim. We compare, per fold:

    volume-only      rank = pred_pressure
    impact v1        rank = pred_pressure * (severity_mean * footprint_mean * junc_blend)   <- product-of-means
    impact v2 (fix)  rank = pred_pressure * mean_event_harm(train window)                   <- event-level
    oracle           rank = realised_harm itself (the ceiling)

All profiles are built on the TRAIN window only (leakage-safe), exactly like backtest.py.

Run: python -m src.evaluate        (venv: pandas + lightgbm; writes outputs/evaluate.json)
"""
from __future__ import annotations
import json
import math
from datetime import datetime
import numpy as np
import pandas as pd
import config as C
from src import features as F
from src.model import train, predict
from src.backtest import add_repeat, build_profile

MIN_TRAIN_WEEKS = 8          # enough history for lags + a stable cell profile
MIN_TEST_EVENTS = 200        # skip a fold whose test week is too thin to score


# --------------------------------------------------------------------------- #
#  Realised harm (ground truth) + capture metrics
# --------------------------------------------------------------------------- #
def event_harm(ev: pd.DataFrame) -> np.ndarray:
    """Per-event congestion harm = severity * footprint * junction multiplier.
    The honest, event-level quantity the ImpactScore tries to anticipate."""
    j = np.where(ev["junction_named"].to_numpy(dtype=bool), C.JUNCTION_FACTOR, 1.0)
    return ev["max_severity"].to_numpy(float) * ev["footprint_w"].to_numpy(float) * j


def harm_by_cell(ev: pd.DataFrame) -> pd.Series:
    return pd.Series(event_harm(ev), index=ev.index).groupby(ev["cell_id"]).sum()


def capture_at(rank: pd.Series, truth_weight: pd.Series, n: int) -> float:
    """Share of total `truth_weight` captured by the top-n cells ranked by `rank`."""
    order = rank.sort_values(ascending=False).index[:n]
    return float(truth_weight.reindex(order).fillna(0).sum() / max(truth_weight.sum(), 1))


# --------------------------------------------------------------------------- #
#  Candidate cell-impact profiles (the v1-vs-v2 comparison)
# --------------------------------------------------------------------------- #
def v1_profile(prof: pd.DataFrame) -> pd.Series:
    """Current product-of-means profile, indexed by cell_id."""
    p = prof.set_index("cell_id")
    return p["severity_mean"] * p["footprint_mean"] * (1 + (C.JUNCTION_FACTOR - 1) * p["junction_share"])


def v2_profile(train_ev: pd.DataFrame) -> pd.Series:
    """Event-level mean harm per cell on the train window (the proposed fix core)."""
    return pd.Series(event_harm(train_ev), index=train_ev.index).groupby(train_ev["cell_id"]).mean()


# --------------------------------------------------------------------------- #
#  Aggregation
# --------------------------------------------------------------------------- #
def mean_ci(vals) -> dict:
    a = np.asarray(vals, float)
    n = len(a)
    if n == 0:
        return {"mean": 0.0, "ci95": 0.0, "n": 0}
    if n == 1:
        return {"mean": round(float(a[0]), 4), "ci95": 0.0, "n": 1}
    m = a.mean()
    se = a.std(ddof=1) / math.sqrt(n)
    return {"mean": round(float(m), 4), "ci95": round(float(1.96 * se), 4), "n": n}


def main():
    events = add_repeat(pd.read_parquet(C.DATA_DIR / "events.parquet"))
    panel = pd.read_parquet(C.DATA_DIR / "panel.parquet")
    panel_lagged = F.add_lags(panel)
    max_week = int(panel["week_index"].max())
    Ns = C.CAPTURE_NS

    folds = []
    for w in range(MIN_TRAIN_WEEKS, max_week + 1):
        tr_ev = events[events["week_index"] < w]
        te_ev = events[events["week_index"] == w]
        if len(te_ev) < MIN_TEST_EVENTS:
            continue

        profile = build_profile(tr_ev)                       # leakage-safe
        mat = F.build_matrix(panel_lagged, profile)
        model = train(mat[mat["week_index"] < w])
        test_df = mat[mat["week_index"] == w].copy()
        if test_df.empty:
            continue
        test_df["pred"] = predict(model, test_df)

        pred = test_df.groupby("cell_id")["pred"].sum()
        truth_count = te_ev.groupby("cell_id").size()
        truth_harm = harm_by_cell(te_ev)
        last4 = range(w - 4, w)
        persist = panel[panel["week_index"].isin(last4)].groupby("cell_id")["count"].mean()

        v1 = pred * v1_profile(profile).reindex(pred.index).fillna(0)
        v2 = pred * v2_profile(tr_ev).reindex(pred.index).fillna(0)

        idx = pred.index.union(truth_count.index).union(truth_harm.index).union(persist.index)
        S = lambda s: s.reindex(idx).fillna(0)
        pred, v1, v2, persist, truth_count, truth_harm = map(S, (pred, v1, v2, persist, truth_count, truth_harm))

        row = {"week": int(w), "test_viol": int(truth_count.sum()), "test_harm": round(float(truth_harm.sum()), 1)}
        for n in Ns:
            # violation capture (the headline forecast metric)
            row[f"viol_model@{n}"] = capture_at(pred, truth_count, n)
            row[f"viol_persist@{n}"] = capture_at(persist, truth_count, n)
            row[f"viol_oracle@{n}"] = capture_at(truth_count, truth_count, n)
            # realised-harm capture (the ImpactScore comparison)
            row[f"harm_volonly@{n}"] = capture_at(pred, truth_harm, n)
            row[f"harm_v1@{n}"] = capture_at(v1, truth_harm, n)
            row[f"harm_v2@{n}"] = capture_at(v2, truth_harm, n)
            row[f"harm_oracle@{n}"] = capture_at(truth_harm, truth_harm, n)
        folds.append(row)

    df = pd.DataFrame(folds)
    summary = {c: mean_ci(df[c].tolist()) for c in df.columns if c not in ("week", "test_viol", "test_harm")}

    out = {
        "method": "rolling-origin (expanding window), single-week-ahead folds",
        "min_train_weeks": MIN_TRAIN_WEEKS, "n_folds": len(folds),
        "fold_weeks": df["week"].tolist() if len(df) else [],
        "capture_ns": Ns,
        "summary": summary, "per_fold": folds,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "note": ("CI = 1.96 * SE across folds (normal approx). harm_* = share of realised "
                 "event-level congestion-harm captured; v1=product-of-means, v2=event-level mean harm."),
    }
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(out, open(C.OUTPUTS_DIR / "evaluate.json", "w"), separators=(",", ":"))

    n = 300 if 300 in Ns else Ns[-1]
    g = lambda k: summary.get(k, {}).get("mean", 0.0)
    c = lambda k: summary.get(k, {}).get("ci95", 0.0)
    print(f"rolling-origin: {len(folds)} folds (weeks {df['week'].min()}..{df['week'].max()})")
    print(f"  VIOL  @{n}: model {g(f'viol_model@{n}'):.3f}±{c(f'viol_model@{n}'):.3f}  "
          f"persist {g(f'viol_persist@{n}'):.3f}  oracle {g(f'viol_oracle@{n}'):.3f}")
    print(f"  HARM  @{n}: vol-only {g(f'harm_volonly@{n}'):.3f}  "
          f"v1 {g(f'harm_v1@{n}'):.3f}±{c(f'harm_v1@{n}'):.3f}  "
          f"v2 {g(f'harm_v2@{n}'):.3f}±{c(f'harm_v2@{n}'):.3f}  oracle {g(f'harm_oracle@{n}'):.3f}")
    print(f"  v2 - v1 harm-capture@{n}: {g(f'harm_v2@{n}') - g(f'harm_v1@{n}'):+.4f}")


if __name__ == "__main__":
    main()
