"""M3 — triage: chronic vs emerging vs operational-waste (three doors).

chronic   -> DULT structural work-order (top-150 every full pre-test month)
emerging  -> enforcement (rising, not chronic)
waste     -> process-fix (high reject-rate cluster)
"""
from __future__ import annotations
import pandas as pd
import config as C

FULL_MONTHS = ["2023-12", "2024-01", "2024-02"]   # March excluded (it's the test set)


def chronic_cells(events: pd.DataFrame, months=FULL_MONTHS, topn=150) -> set:
    sets = []
    for m in months:
        sub = events[events["month"] == m]
        if sub.empty:
            continue
        top = sub.groupby("cell_id").size().sort_values(ascending=False).head(topn).index
        sets.append(set(top))
    return set.intersection(*sets) if sets else set()


def classify(cells: pd.DataFrame, chronic: set, rising_ids: set) -> pd.DataFrame:
    out = cells.copy()

    def k(cid):
        if cid in chronic:
            return "chronic"
        if cid in rising_ids:
            return "emerging"
        return "stable"

    out["klass"] = out["cell_id"].map(k)
    return out


def recommend(row) -> str:
    if row["junction_share"] >= 0.5:
        return "Designated bay + junction protection"
    if row["footprint_mean"] >= 2.5:
        return "Paid off-street / LCV bay"
    if row["repeat_share"] >= 0.4:
        return "Resident permit + bollards"
    return "Paid on-street parking (Area Parking Plan)"


def waste_cells(cells: pd.DataFrame, min_validated_col="validated", thresh=0.40):
    w = cells[cells["reject_rate"] >= thresh]
    if min_validated_col in w:
        w = w[w[min_validated_col] >= 20]
    return w.sort_values("reject_rate", ascending=False)
