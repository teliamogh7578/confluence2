"""M3 — archetypes: cluster cell temporal signatures (land-use proxy, Path A).

Signature = per-cell share across daypart + weekend, derived from our own
timestamps (NO POI). UMAP (fallback PCA) for the 2-D behavior map; KMeans for
labels named by their dominant share.
"""
from __future__ import annotations
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
import config as C


def signature_matrix(events: pd.DataFrame) -> pd.DataFrame:
    tot = events.groupby("cell_id").size()
    feats = pd.DataFrame(index=tot.index)
    for _, _, name in C.DAYPARTS:
        feats[name] = (events[events["daypart"] == name].groupby("cell_id").size()
                       .reindex(tot.index).fillna(0) / tot)
    feats["weekend"] = (events[events["is_weekend"]].groupby("cell_id").size()
                        .reindex(tot.index).fillna(0) / tot)
    return feats.fillna(0.0)


def _name(feats_with_cluster: pd.DataFrame) -> dict:
    names = {}
    for c, grp in feats_with_cluster.groupby("cluster"):
        m = grp.drop(columns="cluster").mean()
        if m.get("weekend", 0) >= 0.40:
            names[c] = "weekend-market"
        elif m.get("Midday", 0) >= 0.20:
            names[c] = "school-midday"
        elif m.get("Morning-peak", 0) >= 0.55:
            names[c] = "office-morning"
        elif m.get("Early", 0) >= 0.40:
            names[c] = "early-clearing"
        else:
            names[c] = "mixed"
    return names


def assign(events: pd.DataFrame, k: int = 5) -> pd.DataFrame:
    feats = signature_matrix(events)
    X = StandardScaler().fit_transform(feats.values)
    try:
        import umap
        emb = umap.UMAP(n_components=2, random_state=42).fit_transform(X)
    except Exception:
        from sklearn.decomposition import PCA
        emb = PCA(n_components=2).fit_transform(X)
    labels = KMeans(n_clusters=k, n_init=10, random_state=42).fit_predict(X)
    feats = feats.assign(cluster=labels)
    names = _name(feats)
    return pd.DataFrame({
        "cell_id": feats.index,
        "archetype": [names[l] for l in labels],
        "emb_x": emb[:, 0], "emb_y": emb[:, 1],
    })
