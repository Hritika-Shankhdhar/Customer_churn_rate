"""Part C: a simple rule, and one model, both trained on the past and tested on the future."""
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler

from src.config import SEED

# Money and counts are very skewed (a few wholesalers), so these go through log(1 + x).
LOG = ["recency_days", "orders", "spend", "spend_90", "median_order", "products", "lateness", "tenure_days"]
PLAIN = ["cancel_share", "one_order", "is_uk", "is_wholesale", "q4_ahead"]
FEATURES = LOG + PLAIN


def _design(df):
    return pd.concat([np.log1p(df[LOG].clip(lower=0)), df[PLAIN].astype(float)], axis=1)


class RecencyRule:
    """Baseline: longer since the last order = more likely gone.

    The past only turns "days since last order" into a percentage. The ranking is pure recency.
    """

    def fit(self, df, y):
        self.curve = IsotonicRegression(out_of_bounds="clip").fit(df["recency_days"], y)
        return self

    def predict(self, df):
        return self.curve.predict(df["recency_days"])

    @staticmethod
    def score(df):
        return df["recency_days"].to_numpy()


class ChurnModel:
    """Logistic regression with an L2 penalty. No class weighting, so outputs stay real probabilities."""

    def __init__(self, alpha=10.0):
        self.pipe = make_pipeline(FunctionTransformer(_design), StandardScaler(),
                                  LogisticRegression(alpha=alpha, max_iter=2000, random_state=SEED))

    def fit(self, df, y):
        self.pipe.fit(df, y)
        return self

    def predict(self, df):
        return self.pipe.predict_proba(df)[:, 1]

    score = predict

    def contributions(self, df):
        """Exact SHAP values in log-odds. For a linear model: coefficient x (value - average)."""
        return pd.DataFrame(self.pipe[:-1].transform(df) * self.pipe[-1].coef_[0], columns=FEATURES, index=df.index)


def walk_forward(windows):
    """Test on each window using only the windows before it."""
    cutoffs = sorted(windows["cutoff"].unique())
    for i in range(1, len(cutoffs)):
        train = windows[windows["cutoff"].isin(cutoffs[:i])]
        test = windows[windows["cutoff"] == cutoffs[i]].reset_index(drop=True)
        yield pd.Timestamp(cutoffs[i]), train, test


def ece(y, p, bins=10):
    """Average gap between predicted and actual churn, over equal-sized groups."""
    t = reliability(y, p, bins)
    return float((t["n"] / t["n"].sum() * (t["predicted"] - t["actual"]).abs()).sum())


def reliability(y, p, bins=10):
    d = pd.DataFrame({"y": np.asarray(y), "p": np.asarray(p)})
    d["bin"] = pd.qcut(d["p"].rank(method="first"), bins, labels=False)
    return d.groupby("bin").agg(predicted=("p", "mean"), actual=("y", "mean"), n=("y", "size")).reset_index()


def scores(y, p, rank=None):
    rank = p if rank is None else rank
    return {"pr_auc": average_precision_score(y, rank), "roc_auc": roc_auc_score(y, rank),
            "brier": brier_score_loss(y, p), "ece": ece(y, p)}
