"""M1 — ingest: the provided CSV -> a tidy events table.

Run:  python -m src.ingest        (needs the venv from requirements.txt)

This mirrors scripts/verify_panel_stdlib.py, which validates the SAME logic using
only the standard library (so the numbers are checkable without pandas).
Key correctness points proven on the real file:
  * created_datetime is UTC (+00) -> convert to IST (+5:30)
  * violation_type is a multi-label JSON array (1.168 labels/row)
  * prefer updated_vehicle_type over vehicle_type (QC correction)
  * 3-decimal grid -> 7,816 occupied cells
"""
from __future__ import annotations
import json
import pandas as pd
import config as C

DEAD_COLS = ["closed_datetime", "action_taken_timestamp",
             "data_sent_to_scita_timestamp", "description"]


def _daypart(hour: int) -> str:
    for lo, hi, name in C.DAYPARTS:
        if lo <= hour < hi:
            return name
    return "Night"


def _parse_labels(s) -> list:
    if not isinstance(s, str) or not s:
        return []
    try:
        v = json.loads(s)
        return v if isinstance(v, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _footprint(vt: str):
    return C.VEHICLE_FOOTPRINT.get(vt, C.DEFAULT_FOOTPRINT)


def load_events(path: str | None = None) -> pd.DataFrame:
    path = path or C.DATA_CSV
    df = pd.read_csv(path, dtype=str, na_values=[C.NULL], keep_default_na=True)

    # ---- timestamps: UTC -> IST ----
    ts = pd.to_datetime(df["created_datetime"], utc=True, errors="coerce")
    ist = ts.dt.tz_convert("Asia/Kolkata").dt.tz_localize(None)
    df["created_ist"] = ist
    df = df[df["created_ist"].notna()].copy()
    df["date"] = df["created_ist"].dt.date
    df["hour"] = df["created_ist"].dt.hour
    df["daypart"] = df["hour"].map(_daypart)
    df["dow"] = df["created_ist"].dt.dayofweek            # 0=Mon .. 6=Sun
    df["is_weekend"] = df["dow"].isin([5, 6])
    df["month"] = df["created_ist"].dt.to_period("M").astype(str)
    base = df["created_ist"].min().normalize()
    df["week_index"] = ((df["created_ist"].dt.normalize() - base).dt.days // 7).astype(int)

    # ---- spatial: 3-decimal grid ----
    df["latitude"] = pd.to_numeric(df["latitude"], errors="coerce")
    df["longitude"] = pd.to_numeric(df["longitude"], errors="coerce")
    df = df[df["latitude"].notna() & df["longitude"].notna()].copy()
    df["cell_lat"] = df["latitude"].round(C.GRID_DP)
    df["cell_lng"] = df["longitude"].round(C.GRID_DP)
    df["cell_id"] = (df["cell_lat"].map("{:.3f}".format) + "_" +
                     df["cell_lng"].map("{:.3f}".format))

    # ---- violations (multi-label) ----
    df["labels"] = df["violation_type"].map(_parse_labels)
    df["n_labels"] = df["labels"].map(len)
    df["parking_labels"] = df["labels"].map(
        lambda L: [x for x in L if x not in C.NON_PARKING_LABELS])
    df["max_severity"] = df["parking_labels"].map(
        lambda L: max((C.VIOLATION_SEVERITY.get(x, C.DEFAULT_SEVERITY) for x in L),
                      default=C.DEFAULT_SEVERITY))

    # ---- vehicle footprint (prefer updated) ----
    veh = df["updated_vehicle_type"].fillna(df["vehicle_type"]).fillna("UNKNOWN")
    df["vehicle"] = veh
    fp = veh.map(_footprint)
    df["footprint_class"] = fp.map(lambda t: t[0])
    df["footprint_w"] = fp.map(lambda t: t[1])

    # ---- validation / junction / plate ----
    df["validation"] = df["validation_status"].fillna("pending").str.lower()
    df["is_rejected"] = df["validation"].eq(C.VALID_REJECTED)
    df["is_approved"] = df["validation"].eq(C.VALID_APPROVED)
    df["is_validated"] = df["is_rejected"] | df["is_approved"]
    df["junction_named"] = df["junction_name"].notna() & df["junction_name"].ne(C.NO_JUNCTION)
    df["plate"] = df["vehicle_number"]

    keep = ["id", "cell_id", "cell_lat", "cell_lng", "created_ist", "date", "hour",
            "daypart", "dow", "is_weekend", "month", "week_index", "vehicle",
            "footprint_class", "footprint_w", "max_severity", "n_labels",
            "junction_named", "validation", "is_rejected", "is_approved",
            "is_validated", "plate", "police_station", "center_code"]
    keep = [c for c in keep if c in df.columns]
    return df[keep].reset_index(drop=True)


def main():
    df = load_events()
    C.DATA_DIR.mkdir(exist_ok=True)
    out = C.DATA_DIR / "events.parquet"
    df.to_parquet(out, index=False)
    print(f"events: {len(df):,} rows | {df['cell_id'].nunique():,} cells | "
          f"weeks {df['week_index'].min()}..{df['week_index'].max()} -> {out}")


if __name__ == "__main__":
    main()
