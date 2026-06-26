"""M2 — model: LightGBM regressor on log1p(count).

log1p tames the Pareto skew (top 1% of cells = 33% of volume); we rank cells by the
back-transformed prediction for Capture@N. Categoricals are passed natively (no
one-hot); trees need no scaling.
"""
from __future__ import annotations
import numpy as np
import lightgbm as lgb
from src.features import FEATURES, CAT_FEATURES


def _prep(df):
    X = df[FEATURES].copy()
    for c in CAT_FEATURES:
        X[c] = X[c].astype("category")
    return X


def train(df_train):
    X = _prep(df_train)
    y = np.log1p(df_train["count"].to_numpy(dtype=float))
    model = lgb.LGBMRegressor(
        n_estimators=500, learning_rate=0.04, num_leaves=63,
        min_child_samples=40, subsample=0.8, colsample_bytree=0.8,
        random_state=42, n_jobs=-1,
    )
    model.fit(X, y, categorical_feature=CAT_FEATURES)
    return model


def predict(model, df):
    pred = model.predict(_prep(df))
    return np.clip(np.expm1(pred), 0, None)
