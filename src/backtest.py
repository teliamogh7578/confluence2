"""M2 — backtest: LightGBM forecast vs baselines vs oracle (leakage-safe).

Train: created_ist <= TRAIN_END. Test: March 2024. Cell-character profile is built
on the TRAIN window only. Writes outputs/backtest.json and data/cell_pred.parquet
(per-cell predicted March pressure, used by export_json for the map).

Run: python -m src.backtest
"""
from __future__ import annotations
import json
import pandas as pd
import config as C
from src import features as F
from src.model import train, predict


def add_repeat(events: pd.DataFrame) -> pd.DataFrame:
    pc = events["plate"].value_counts(dropna=True)
    rep = set(pc[pc >= 2].index)
    return events.assign(is_repeat=events["plate"].isin(rep))


def build_profile(train_events: pd.DataFrame) -> pd.DataFrame:
    ev = train_events
    tot = ev.groupby("cell_id").size()
    prof = pd.DataFrame(index=tot.index)
    prof.index.name = "cell_id"
    prof["severity_mean"] = ev.groupby("cell_id")["max_severity"].mean()
    prof["footprint_mean"] = ev.groupby("cell_id")["footprint_w"].mean()
    prof["junction_share"] = ev.groupby("cell_id")["junction_named"].mean()
    prof["repeat_share"] = ev.groupby("cell_id")["is_repeat"].mean()
    val = ev[ev["is_validated"]]
    prof["reject_rate"] = val.groupby("cell_id")["is_rejected"].mean()
    for _, _, name in C.DAYPARTS:
        prof[f"sig_{name}"] = ev[ev["daypart"] == name].groupby("cell_id").size() / tot
    prof["sig_weekend"] = ev[ev["is_weekend"]].groupby("cell_id").size() / tot
    prof["station"] = ev.groupby("cell_id")["police_station"].agg(
        lambda s: s.mode().iat[0] if not s.mode().empty else None)
    return prof.reset_index().fillna(0.0)


def capture(rank_series: pd.Series, test_counts: pd.Series, n: int) -> float:
    order = rank_series.sort_values(ascending=False).index[:n]
    return float(test_counts.reindex(order).fillna(0).sum() / max(test_counts.sum(), 1))


def main():
    events = add_repeat(pd.read_parquet(C.DATA_DIR / "events.parquet"))
    panel = pd.read_parquet(C.DATA_DIR / "panel.parquet")
    cre = pd.to_datetime(events["created_ist"])
    train_end, test_start, test_end = map(pd.Timestamp, (C.TRAIN_END, C.TEST_START, C.TEST_END))

    ev_train = events[cre <= train_end]
    ev_test = events[(cre >= test_start) & (cre <= test_end)]
    train_max_week = int(ev_train["week_index"].max())
    test_weeks = sorted(ev_test["week_index"].unique())

    profile = build_profile(ev_train)
    mat = F.build_matrix(F.add_lags(panel), profile)

    model = train(mat[mat["week_index"] <= train_max_week])
    test_df = mat[mat["week_index"].isin(test_weeks)].copy()
    test_df["pred"] = predict(model, test_df)

    pred_cell = test_df.groupby("cell_id")["pred"].sum()
    test_counts = ev_test.groupby("cell_id").size()
    train_counts = ev_train.groupby("cell_id").size()
    last4 = range(train_max_week - 3, train_max_week + 1)
    persist = panel[panel["week_index"].isin(last4)].groupby("cell_id")["count"].mean()

    idx = train_counts.index.union(test_counts.index).union(pred_cell.index)
    S = lambda x: x.reindex(idx).fillna(0)
    pred_cell, test_counts, train_counts, persist = map(S, (pred_cell, test_counts, train_counts, persist))

    curve = [{
        "n": n,
        "model": round(capture(pred_cell, test_counts, n), 4),
        "persistence": round(capture(persist, test_counts, n), 4),
        "all_history": round(capture(train_counts, test_counts, n), 4),
        "oracle": round(capture(test_counts, test_counts, n), 4),
    } for n in range(25, 601, 25)]

    bt = {
        "train_period": f"{C.TRAIN_START}..{C.TRAIN_END}",
        "test_period": C.TEST_START[:7],
        "total_test_violations": int(test_counts.sum()),
        "model_is_baseline": False,
        "curve": curve,
        "static154": {"n": C.STATIC_LIST_N, "capture": round(capture(train_counts, test_counts, C.STATIC_LIST_N), 4)},
        "metrics": {
            "model@300": round(capture(pred_cell, test_counts, 300), 4),
            "persistence@300": round(capture(persist, test_counts, 300), 4),
            "oracle@300": round(capture(test_counts, test_counts, 300), 4),
            "lift_model_vs_persistence@300": round(
                capture(pred_cell, test_counts, 300) - capture(persist, test_counts, 300), 4),
        },
    }
    C.OUTPUTS_DIR.mkdir(exist_ok=True)
    json.dump(bt, open(C.OUTPUTS_DIR / "backtest.json", "w"), separators=(",", ":"))
    (pred_cell.rename("pred_pressure").reset_index()
        .to_parquet(C.DATA_DIR / "cell_pred.parquet", index=False))

    m = bt["metrics"]
    print(f"backtest: model@300={m['model@300']:.3f} persistence@300={m['persistence@300']:.3f} "
          f"oracle@300={m['oracle@300']:.3f} lift={m['lift_model_vs_persistence@300']:+.3f}")


if __name__ == "__main__":
    main()
