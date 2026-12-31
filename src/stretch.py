"""Stretch checks: calibration, uncertainty, break-even, drift, slices and explanations."""
import numpy as np
import pandas as pd
from scipy.stats import ks_2samp
from sklearn.linear_model import LogisticRegression

from src.config import BUDGET_SHARE, COST, MARGIN, SAVE_RATE, SEED
from src.model import FEATURES, ChurnModel, scores
from src.policy import choose, customer_profit


def _logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p)).reshape(-1, 1)


def calibration(windows):
    """Platt scaling in strict time order: fit on old windows, calibrate on the next, test on the one after."""
    cutoffs = sorted(windows["cutoff"].unique())
    rows = []
    for i in range(2, len(cutoffs)):
        fit = windows[windows["cutoff"].isin(cutoffs[:i - 1])]
        cal, test = (windows[windows["cutoff"] == cutoffs[j]] for j in (i - 1, i))
        model = ChurnModel().fit(fit, fit["churned"])
        platt = LogisticRegression(alpha=1e-6).fit(_logit(model.predict(cal)), cal["churned"])
        before = model.predict(test)
        after = platt.predict_proba(_logit(before))[:, 1]
        b, a = scores(test["churned"], before), scores(test["churned"], after)
        rows.append({"calibrated_on": pd.Timestamp(cutoffs[i - 1]).date(), "tested_on": pd.Timestamp(cutoffs[i]).date(),
                     "ece_before": b["ece"], "ece_after": a["ece"], "brier_before": b["brier"], "brier_after": a["brier"]})
    return pd.DataFrame(rows)


def bootstrap(test, budget, n=2000):
    """Redraw the customers with replacement, let each policy choose again, and see how profit moves."""
    rng = np.random.default_rng(SEED)
    names = ["A", "B", "C", "rule_value", "top_spenders"]
    draws = {k: np.empty(n) for k in names}
    small = test[["customer_id", "recency_days", "p_churn", "p_rule", "spend_90", "churned"]]
    for i in range(n):
        d = small.iloc[rng.integers(0, len(small), len(small))]
        profit = customer_profit(d, COST, MARGIN, SAVE_RATE).to_numpy()
        for k in names:
            draws[k][i] = profit[choose(d, k, budget, COST, MARGIN, SAVE_RATE)].sum()
    d = pd.DataFrame(draws)
    for other in ["A", "B", "rule_value", "top_spenders"]:
        d[f"C minus {other}"] = d["C"] - d[other]
    return pd.DataFrame({"low": d.quantile(0.025), "median": d.median(), "high": d.quantile(0.975),
                         "share_above_zero": (d > 0).mean()}).rename_axis("quantity").reset_index()


def break_even(test, budget):
    """We mail the list chosen with the default assumptions. What if the truth turns out different?"""
    mailed = test[choose(test, "C", budget, COST, MARGIN, SAVE_RATE)]
    rows = [{"save_rate": s, "margin": m, "net_profit": customer_profit(mailed, COST, m, s).sum()}
            for s in (0.02, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40) for m in (0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50)]
    return pd.DataFrame(rows)


def psi(a, b, bins=10):
    """Population stability index. Rule of thumb: under 0.1 stable, 0.1-0.25 watch, over 0.25 shifted."""
    edges = np.unique(np.quantile(a, np.linspace(0, 1, bins + 1)[1:-1]))
    pa, pb = (np.bincount(np.searchsorted(edges, v, side="right"), minlength=len(edges) + 1) / len(v) for v in (a, b))
    pa, pb = np.clip(pa, 1e-4, None), np.clip(pb, 1e-4, None)
    return float(((pb - pa) * np.log(pb / pa)).sum())


def drift(windows, test_cutoff):
    """Two questions: is the test unlike the past, and are Q4 windows unlike the rest of the year?"""
    pairs = {"test vs past": (windows["cutoff"] < test_cutoff, windows["cutoff"] == test_cutoff),
             "Q4 vs rest of year": (windows["q4_ahead"] == 0, windows["q4_ahead"] == 1)}
    rows = []
    for name, (a, b) in pairs.items():
        for f in [f for f in FEATURES if f != "q4_ahead"] + ["churned"]:
            x, y = windows.loc[a, f].to_numpy(float), windows.loc[b, f].to_numpy(float)
            ks = ks_2samp(x, y)
            rows.append({"comparison": name, "feature": f, "psi": psi(x, y), "ks": ks.statistic, "p_value": ks.pvalue})
    return pd.DataFrame(rows)


def slices(test, budget):
    """Is the model equally good, and the money equally made, for each kind of customer?"""
    mask = choose(test, "C", budget, COST, MARGIN, SAVE_RATE)
    profit = customer_profit(test, COST, MARGIN, SAVE_RATE).where(mask, 0.0)
    rows = []
    for name, col, val in [("Wholesale", "is_wholesale", 1), ("Retail", "is_wholesale", 0), ("One order", "one_order", 1),
                           ("Repeat", "one_order", 0), ("UK", "is_uk", 1), ("International", "is_uk", 0)]:
        k = test[col] == val
        d = test[k]
        rows.append({"slice": name, "customers": len(d), "churn_rate": d["churned"].mean(), "mean_predicted": d["p_churn"].mean(),
                     **{m: v for m, v in scores(d["churned"], d["p_churn"]).items() if m != "ece"},
                     "targeted_by_C": int(mask[k].sum()), "profit_C": profit[k].sum()})
    return pd.DataFrame(rows)


def concentration(test, budget):
    """How much of policy C's profit rests on a handful of customers?"""
    mask = choose(test, "C", budget, COST, MARGIN, SAVE_RATE)
    p = customer_profit(test, COST, MARGIN, SAVE_RATE)[mask].sort_values(ascending=False)
    earned = p.sum() + COST * len(p)
    return {"break_even_save_rate": SAVE_RATE * COST * len(p) / earned, "net_profit": p.sum(), "top_1": p.head(1).sum(), "top_5": p.head(5).sum(), "without_top_5": p.iloc[5:].sum(),
            "offers_that_paid": int((p > 0).sum()), "offers": len(p)}


def default_budget(test):
    """10% of active customers, in money."""
    return int(len(test) * BUDGET_SHARE) * COST
