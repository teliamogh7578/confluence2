"""M5 (F8) — quality: the booking-quality classifier (cut the rejection waste).

~30% of *validated* bookings are REJECTED at QC — officer effort that produces no
enforceable ticket. If we can predict, at booking time, which bookings will be
rejected, a reviewer can triage the riskiest ones first (or auto-flag them for a
second photo) and stop burning the queue on doomed bookings.

Target: rejected (1) vs approved (0), over VALIDATED bookings only (the 42% still
`pending` are an open state, not a label). Trained on Nov 2023-Feb 2024, tested on
March — the same honest time-split as the forecast. The cell-level reject-rate
feature is computed on the TRAIN window only (no peeking at the test period).

The metric helpers (`auc_score`, `lift_curve`, `segment_rates`, `top_drivers`) are
pure-python so scripts/build_outputs_stdlib.py can emit a real segment-baseline
quality.json in the sandbox; `main()` here upgrades it with a LightGBM model + AUC.

Run: python -m src.quality        (after ingest)
"""
from __future__ import annotations
import json
from datetime import datetime
import config as C


# --------------------------------------------------------------------------- #
#  Pure metrics (shared with the stdlib pipeline)
# --------------------------------------------------------------------------- #
def auc_score(scored) -> float:
    """ROC-AUC via the Mann-Whitney U statistic (tie-aware). Pure python.

    scored: list of (score, label) with label in {0, 1}.
    """
    pos = sum(1 for _, y in scored if y == 1)
    neg = len(scored) - pos
    if pos == 0 or neg == 0:
        return 0.5
    order = sorted(scored, key=lambda t: t[0])
    rank_sum_pos, i, n = 0.0, 0, len(order)
    while i < n:                                   # average-rank tie handling
        j = i
        while j < n and order[j][0] == order[i][0]:
            j += 1
        avg_rank = (i + 1 + j) / 2.0               # mean of ranks (i+1)..j
        rank_sum_pos += avg_rank * sum(1 for t in order[i:j] if t[1] == 1)
        i = j
    return (rank_sum_pos - pos * (pos + 1) / 2.0) / (pos * neg)


def lift_curve(scored, n_bins: int = 10) -> list:
    """Triage payoff: review the riskiest X% of bookings, catch Y% of rejections.

    Returns [{reviewed, caught}] from 0% to 100% in `n_bins` steps.
    """
    s = sorted(scored, key=lambda t: t[0], reverse=True)
    total_pos = sum(y for _, y in s) or 1
    n = len(s)
    out = [{"reviewed": 0.0, "caught": 0.0}]
    for b in range(1, n_bins + 1):
        cut = round(n * b / n_bins)
        caught = sum(y for _, y in s[:cut])
        out.append({"reviewed": round(cut / n, 3), "caught": round(caught / total_pos, 3)})
    return out


def segment_rates(rows, min_n: int = C.QUALITY_MIN_SEG) -> dict:
    """rows: iterable of (segment_value, is_rejected_int) -> {value: [n, rejects]}
    keeping only segments with >= min_n bookings."""
    agg: dict = {}
    for v, rej in rows:
        a = agg.setdefault(v, [0, 0])
        a[0] += 1
        a[1] += int(rej)
    return {v: a for v, a in agg.items() if a[0] >= min_n}


def rank_segments(seg_by_feature, base, top=C.QUALITY_TOP_DRIVERS,
                  min_n=C.QUALITY_MIN_SEG) -> list:
    """Rank pre-aggregated segments by reject rate.

    seg_by_feature: {feature_name: {value: [n, rejects]}}
    base: overall reject rate (for the lift = segment_rate / base).
    """
    cands = []
    for fname, segs in seg_by_feature.items():
        for v, (n, rej) in segs.items():
            if n < min_n:
                continue
            rate = rej / n
            cands.append({
                "feature": fname, "segment": str(v), "n": int(n),
                "reject_rate": round(rate, 3),
                "lift": round(rate / base, 2) if base else 0.0,
            })
    cands.sort(key=lambda d: (d["reject_rate"], d["n"]), reverse=True)
    return cands[:top]


def top_drivers(feature_rows, base, top=C.QUALITY_TOP_DRIVERS,
                min_n=C.QUALITY_MIN_SEG) -> list:
    """Surface the segments most predictive of rejection, from RAW rows.

    feature_rows: {feature_name: iterable of (value, is_rejected_int)}
    """
    seg_by_feature = {f: segment_rates(rows, 1) for f, rows in feature_rows.items()}
    return rank_segments(seg_by_feature, base, top, min_n)


# --------------------------------------------------------------------------- #
#  Production entry point (LightGBM)
# --------------------------------------------------------------------------- #
def main():
    import pandas as pd
    import lightgbm as lgb

    events = pd.read_parquet(C.DATA_DIR / "events.parquet")
    val = events[events["is_validated"]].copy()
    val["y"] = val["is_rejected"].astype(int)
    cre = pd.to_datetime(val["created_ist"])
    tr = val[cre <= pd.Timestamp(C.TRAIN_END)]
    te = val[(cre >= pd.Timestamp(C.TEST_START)) & (cre <= pd.Timestamp(C.TEST_END))]
    base = float(te["y"].mean()) if len(te) else float(tr["y"].mean())
    base_tr = float(tr["y"].mean())

    cell_rej = tr.groupby("cell_id")["y"].mean()      # leakage-safe: train only
    NUM = ["hour", "footprint_w", "max_severity", "n_labels", "dow", "cell_rej"]
    BOOLF = ["is_weekend", "junction_named"]
    CATF = ["station", "daypart", "vehicle"]

    def prep(df):
        X = df[["hour", "footprint_w", "max_severity", "n_labels", "dow",
                "is_weekend", "junction_named"]].copy()
        X["cell_rej"] = df["cell_id"].map(cell_rej).fillna(base_tr)
        X["station"] = df["police_station"] if "police_station" in df else df.get("station")
        X["daypart"] = df["daypart"]
        X["vehicle"] = df["vehicle"]
        for b in BOOLF:
            X[b] = X[b].astype(int)
        for c in CATF:
            X[c] = X[c].astype("category")
        return X[NUM + BOOLF + CATF]

    Xtr, ytr = prep(tr), tr["y"].to_numpy()
    Xte, yte = prep(te), te["y"].to_numpy()
    clf = lgb.LGBMClassifier(
        n_estimators=400, learning_rate=0.04, num_leaves=48, min_child_samples=60,
        subsample=0.8, colsample_bytree=0.8, random_state=42, n_jobs=-1)
    clf.fit(Xtr, ytr, categorical_feature=CATF)
    p = clf.predict_proba(Xte)[:, 1]

    scored = list(zip(p.tolist(), yte.tolist()))
    auc = auc_score(scored)
    lift = lift_curve(scored)
    imp = sorted(zip(Xtr.columns, clf.feature_importances_),
                 key=lambda t: t[1], reverse=True)
    importances = [{"feature": f, "importance": int(v)} for f, v in imp[:8]]

    st_col = tr["police_station"] if "police_station" in tr else tr["station"]
    feature_rows = {
        "Station": zip(st_col.astype(str), tr["y"]),
        "Vehicle": zip(tr["vehicle"].astype(str), tr["y"]),
        "Daypart": zip(tr["daypart"].astype(str), tr["y"]),
        "Junction": zip(tr["junction_named"].map({True: "At a junction", False: "Mid-block"}), tr["y"]),
    }
    drivers = top_drivers(feature_rows, base_tr)

    obj = {
        "target": "rejected vs approved (validated bookings only)",
        "train_period": f"{C.TRAIN_START}..{C.TRAIN_END}",
        "test_period": C.TEST_START[:7],
        "n_validated_train": int(len(tr)),
        "n_validated_test": int(len(te)),
        "base_reject_rate": round(base, 3),
        "model": "LightGBM",
        "auc": round(float(auc), 3),
        "lift_curve": lift,
        "drivers": drivers,
        "importances": importances,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(obj, open(C.OUTPUTS_DIR / "quality.json", "w"), separators=(",", ":"))
    print(f"quality: AUC {auc:.3f} | base reject {base * 100:.1f}% | "
          f"n_test {len(te):,} | top driver {drivers[0]['segment'] if drivers else '—'}")


if __name__ == "__main__":
    main()
