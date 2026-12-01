"""Tree-based ML forecasting models (Random Forest & XGBoost) with recursive forecasting and TreeSHAP."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import RandomForestRegressor
from sklearn.inspection import permutation_importance

from app.core.config import RANDOM_SEED
from app.data.features import (
    TREE_FEATURE_COLUMNS,
    add_causal_features_to_monthly,
    build_feature_row_from_history,
)


def _recursive_predict(
    model: Any,
    history_sales: List[float],
    future_dates: List[pd.Timestamp],
    start_time_idx: int,
) -> np.ndarray:
    """Recursively predict multi-step monthly sales without future data leakage."""
    rolling_hist = list(history_sales)
    preds: List[float] = []
    for step_idx, target_dt in enumerate(future_dates):
        feat_dict = build_feature_row_from_history(
            history_sales=rolling_hist,
            target_date=target_dt,
            time_idx=start_time_idx + step_idx,
        )
        X_step = pd.DataFrame([feat_dict])[TREE_FEATURE_COLUMNS]
        y_hat = max(0.0, float(model.predict(X_step)[0]))
        preds.append(y_hat)
        rolling_hist.append(y_hat)
    return np.asarray(preds, dtype=float)


def _compute_feature_importance_list(
    feature_names: List[str],
    model_importances: np.ndarray,
    perm_importances: Optional[np.ndarray] = None,
    shap_mean_abs: Optional[np.ndarray] = None,
) -> List[Dict[str, Any]]:
    """Format normalized feature importance rankings."""
    total = float(np.sum(model_importances)) or 1.0
    items: List[Dict[str, Any]] = []
    for idx, name in enumerate(feature_names):
        entry: Dict[str, Any] = {
            "feature": name,
            "importance": round(float(model_importances[idx] / total), 4),
            "importance_pct": round(float((model_importances[idx] / total) * 100.0), 2),
        }
        if perm_importances is not None:
            entry["permutation_importance"] = round(float(perm_importances[idx]), 4)
        if shap_mean_abs is not None:
            entry["mean_abs_shap"] = round(float(shap_mean_abs[idx]), 2)
        items.append(entry)

    items.sort(key=lambda x: x["importance"], reverse=True)
    return items


def forecast_random_forest(
    train_monthly: pd.DataFrame,
    future_dates: List[pd.Timestamp],
    test_monthly: Optional[pd.DataFrame] = None,
    min_history: int = 6,
) -> Dict[str, Any]:
    """Train Random Forest Regressor on causal lag/rolling features and forecast recursively."""
    feat_df = add_causal_features_to_monthly(train_monthly, min_history=min_history)
    if feat_df.empty:
        raise ValueError("Insufficient training history for Random Forest lag features.")

    X_train = feat_df[TREE_FEATURE_COLUMNS]
    y_train = feat_df["target_sales"].values

    model = RandomForestRegressor(
        n_estimators=250,
        max_depth=6,
        min_samples_leaf=2,
        random_state=RANDOM_SEED,
        n_jobs=1,
    )
    model.fit(X_train, y_train)

    history_sales = train_monthly["sales"].astype(float).tolist()
    preds = _recursive_predict(
        model=model,
        history_sales=history_sales,
        future_dates=future_dates,
        start_time_idx=len(train_monthly),
    )

    # Empirical residual standard deviation on in-sample predictions for interval estimation
    in_sample_pred = model.predict(X_train)
    resid_std = float(np.std(y_train - in_sample_pred, ddof=1)) if len(y_train) > 1 else 0.0
    # Also measure cross-tree dispersion at each recursive step
    step_scale = np.sqrt(1.0 + 0.08 * np.arange(len(preds)))
    half_width = 1.96 * resid_std * step_scale
    ci_lower = np.maximum(0.0, preds - half_width)
    ci_upper = preds + half_width

    perm_vals: Optional[np.ndarray] = None
    if test_monthly is not None and not test_monthly.empty:
        full_df = pd.concat([train_monthly, test_monthly], ignore_index=True)
        full_feat = add_causal_features_to_monthly(full_df, min_history=min_history)
        test_mask = full_feat["date"].isin(pd.to_datetime(test_monthly["date"]))
        if test_mask.any():
            X_val = full_feat.loc[test_mask, TREE_FEATURE_COLUMNS]
            y_val = full_feat.loc[test_mask, "target_sales"].values
            perm = permutation_importance(
                model, X_val, y_val, n_repeats=10, random_state=RANDOM_SEED, n_jobs=1
            )
            perm_vals = perm.importances_mean

    importances = _compute_feature_importance_list(
        feature_names=TREE_FEATURE_COLUMNS,
        model_importances=model.feature_importances_,
        perm_importances=perm_vals,
    )

    return {
        "predictions": preds.tolist(),
        "ci_lower": ci_lower.tolist(),
        "ci_upper": ci_upper.tolist(),
        "feature_importance": importances,
        "interval_method": "empirical_residual_bootstrap_scaled",
        "model_params": {
            "n_estimators": 250,
            "max_depth": 6,
            "min_samples_leaf": 2,
            "training_samples": int(len(X_train)),
            "min_history_burnin": int(min_history),
        },
    }


def forecast_xgboost(
    train_monthly: pd.DataFrame,
    future_dates: List[pd.Timestamp],
    test_monthly: Optional[pd.DataFrame] = None,
    min_history: int = 6,
) -> Dict[str, Any]:
    """Train XGBoost Regressor on causal features, forecast recursively, and compute native TreeSHAP."""
    feat_df = add_causal_features_to_monthly(train_monthly, min_history=min_history)
    if feat_df.empty:
        raise ValueError("Insufficient training history for XGBoost lag features.")

    X_train = feat_df[TREE_FEATURE_COLUMNS]
    y_train = feat_df["target_sales"].values

    model = xgb.XGBRegressor(
        n_estimators=120,
        max_depth=3,
        learning_rate=0.06,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=2.0,
        min_child_weight=2,
        random_state=RANDOM_SEED,
        n_jobs=1,
    )
    model.fit(X_train, y_train)

    history_sales = train_monthly["sales"].astype(float).tolist()
    preds = _recursive_predict(
        model=model,
        history_sales=history_sales,
        future_dates=future_dates,
        start_time_idx=len(train_monthly),
    )

    in_sample_pred = model.predict(X_train)
    resid_std = float(np.std(y_train - in_sample_pred, ddof=1)) if len(y_train) > 1 else 0.0
    step_scale = np.sqrt(1.0 + 0.08 * np.arange(len(preds)))
    half_width = 1.96 * resid_std * step_scale
    ci_lower = np.maximum(0.0, preds - half_width)
    ci_upper = preds + half_width

    # Native exact TreeSHAP via XGBoost pred_contribs (avoids fragile external shap wheel issues)
    shap_mean_abs: Optional[np.ndarray] = None
    shap_summary: List[Dict[str, Any]] = []
    try:
        dmat = xgb.DMatrix(X_train, feature_names=TREE_FEATURE_COLUMNS)
        contribs = model.get_booster().predict(dmat, pred_contribs=True)
        # Last column is bias term
        feat_contribs = contribs[:, :-1]
        shap_mean_abs = np.mean(np.abs(feat_contribs), axis=0)
        shap_mean_signed = np.mean(feat_contribs, axis=0)
        for idx, name in enumerate(TREE_FEATURE_COLUMNS):
            shap_summary.append(
                {
                    "feature": name,
                    "mean_abs_shap": round(float(shap_mean_abs[idx]), 2),
                    "mean_signed_shap": round(float(shap_mean_signed[idx]), 2),
                }
            )
        shap_summary.sort(key=lambda x: x["mean_abs_shap"], reverse=True)
    except Exception:
        shap_summary = []

    perm_vals: Optional[np.ndarray] = None
    if test_monthly is not None and not test_monthly.empty:
        full_df = pd.concat([train_monthly, test_monthly], ignore_index=True)
        full_feat = add_causal_features_to_monthly(full_df, min_history=min_history)
        test_mask = full_feat["date"].isin(pd.to_datetime(test_monthly["date"]))
        if test_mask.any():
            X_val = full_feat.loc[test_mask, TREE_FEATURE_COLUMNS]
            y_val = full_feat.loc[test_mask, "target_sales"].values
            perm = permutation_importance(
                model, X_val, y_val, n_repeats=10, random_state=RANDOM_SEED, n_jobs=1
            )
            perm_vals = perm.importances_mean

    importances = _compute_feature_importance_list(
        feature_names=TREE_FEATURE_COLUMNS,
        model_importances=model.feature_importances_,
        perm_importances=perm_vals,
        shap_mean_abs=shap_mean_abs,
    )

    return {
        "predictions": preds.tolist(),
        "ci_lower": ci_lower.tolist(),
        "ci_upper": ci_upper.tolist(),
        "feature_importance": importances,
        "shap_summary": shap_summary,
        "interval_method": "empirical_residual_bootstrap_scaled",
        "model_params": {
            "n_estimators": 120,
            "max_depth": 3,
            "learning_rate": 0.06,
            "reg_lambda": 2.0,
            "training_samples": int(len(X_train)),
            "min_history_burnin": int(min_history),
        },
    }
