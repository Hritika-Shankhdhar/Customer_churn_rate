"""Run everything: python -m src.run   (two to three minutes on a laptop, plus the first download)"""
import json
from concurrent.futures import ProcessPoolExecutor

import matplotlib
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from src import backtest, clean, site, stretch
from src.config import (APP_DATA, BUDGET_SHARE, CLEAN, COST, CUTOFFS, HORIZON_DAYS, MARGIN, REPORTS, SAVE_RATE, TEST_CUTOFF)
from src.load import load_raw
from src.model import FEATURES, ChurnModel, RecencyRule, reliability, scores, walk_forward
from src.policy import evaluate


def _leak_job(cutoff):
    return backtest.leakage_check(load_raw(), pd.read_parquet(CLEAN / "sales.parquet"),
                                  pd.read_parquet(CLEAN / "cancellations.parquet"), cutoff)


def score_windows(windows):
    """Every tested window: predictions, metrics and policy results."""
    preds, metrics, money = [], [], []
    for cutoff, train, test in walk_forward(windows):
        rule, model = RecencyRule().fit(train, train["churned"]), ChurnModel().fit(train, train["churned"])
        test["p_rule"], test["p_churn"] = rule.predict(test), model.predict(test)
        test = test.join(model.contributions(test).add_prefix("why_"))
        for name, p, rank in [("Recency rule", test["p_rule"], rule.score(test)), ("Logistic model", test["p_churn"], None)]:
            metrics.append({"test_from": cutoff.date(), "method": name, "train_rows": len(train), "customers": len(test),
                            "churn_rate": test["churned"].mean(), **scores(test["churned"], p, rank)})
        budget = stretch.default_budget(test)
        for k in ["A", "B", "C", "rule_value", "top_spenders"]:
            money.append({"test_from": cutoff.date(), "budget": budget, **evaluate(test, k, budget, COST, MARGIN, SAVE_RATE)})
        preds.append(test)
    return pd.concat(preds, ignore_index=True), pd.DataFrame(metrics), pd.DataFrame(money), model


def reliability_chart(rel):
    fig, ax = plt.subplots(figsize=(6, 5))
    ax.plot([0, 1], [0, 1], color="#9aa0a6", ls="--", lw=1, label="Perfect")
    for name, t, colour in [("Recency rule", rel["rule"], "#c2792b"), ("Logistic model", rel["model"], "#1f5f5b")]:
        ax.plot(t["predicted"], t["actual"], "o-", color=colour, label=name)
    ax.set(xlabel="Predicted chance of leaving", ylabel="Share who really left", xlim=(0, 1), ylim=(0, 1),
           title=f"Reliability on the final test window (from {TEST_CUTOFF:%d %b %Y})")
    ax.legend(frameon=False)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(REPORTS / "reliability.png", dpi=150)
    plt.close(fig)


def main():
    sales, events, raw, customers, quality = clean.run()
    sales.to_parquet(CLEAN / "sales.parquet")
    events.to_parquet(CLEAN / "cancellations.parquet")
    print("A. totals reconcile:", f"{len(raw):,} raw rows -> {len(sales):,} clean rows, {len(customers):,} customers")

    backtest.check_windows(last_date=raw["date"].max())
    with ProcessPoolExecutor(3) as pool:
        leak = pd.DataFrame(pool.map(_leak_job, CUTOFFS))
    assert leak[["values_changed", "values_changed_if_orders_kept"]].to_numpy().sum() == 0, "a feature is reading the future"
    print(f"B. leakage check: {leak['values_compared'].sum():,} feature values rebuilt from the past only, "
          f"{leak['values_changed'].sum()} changed")

    windows = backtest.build_windows(sales, events)
    preds, metrics, money, model = score_windows(windows)
    late = []
    for mode, text in [("drop_order", "whole order left out (used)"), ("drop", "only cancelled items left out"), ("as_known", "order kept, cancellation hidden")]:
        m, p = (metrics, money) if mode == "drop_order" else score_windows(backtest.build_windows(sales, events, mode))[1:3]
        m = m[m["method"] == "Logistic model"][["test_from", "customers", "pr_auc", "roc_auc", "brier"]]
        late.append(m.assign(late_cancelled_orders=text, profit_C=p.loc[p["policy"] == "C", "net_profit"].to_numpy()))
    late = pd.concat(late)

    test = preds[preds["cutoff"] == TEST_CUTOFF].reset_index(drop=True)
    budget = stretch.default_budget(test)
    rel = {"rule": reliability(test["churned"], test["p_rule"]), "model": reliability(test["churned"], test["p_churn"])}
    reliability_chart(rel)
    importance = test[[f"why_{f}" for f in FEATURES]].abs().mean().rename(lambda c: c[4:]).sort_values(ascending=False)
    importance = pd.DataFrame({"feature": importance.index, "mean_abs_shap": importance.to_numpy(),
                               "coefficient": pd.Series(model.pipe[-1].coef_[0], FEATURES)[importance.index].to_numpy()})
    monthly = (sales.assign(net=sales["revenue"] - sales["line_id"].map(events.groupby("line_id")["value"].sum()).fillna(0))
               .groupby(sales["date"].dt.strftime("%Y-%m"))["net"].sum().round(0).rename_axis("month").reset_index())

    tables = {"data_quality": quality, "leakage_check": leak, "metrics": metrics, "policies": money,
              "late_cancellations": late, "calibration": stretch.calibration(windows), "bootstrap": stretch.bootstrap(test, budget),
              "break_even": stretch.break_even(test, budget), "drift": stretch.drift(windows, TEST_CUTOFF),
              "slices": stretch.slices(test, budget), "importance": importance, "monthly_revenue": monthly,
              "reliability": pd.concat([t.assign(method=k) for k, t in rel.items()])}
    for name, t in tables.items():
        t.round(4).to_csv(REPORTS / f"{name}.csv", index=False)

    APP_DATA.mkdir(parents=True, exist_ok=True)
    keep = ["cutoff", "customer_id", "recency_days", "orders", "spend", "spend_90", "p_churn", "p_rule", "churned",
            "one_order", "is_uk", "is_wholesale"] + [f"why_{f}" for f in FEATURES]
    preds[keep].assign(cutoff=preds["cutoff"].dt.date).round(4).to_csv(APP_DATA / "predictions.csv", index=False)
    results = {k: json.loads(t.round(4).to_json(orient="records", date_format="iso")) for k, t in tables.items()}
    results["facts"] = {"raw_rows": len(raw), "clean_rows": len(sales), "customers": len(customers),
                        "wholesale_customers": int(customers["is_wholesale"].sum()),
                        "wholesale_share": round(customers.loc[customers["is_wholesale"], "net_revenue"].sum() / customers["net_revenue"].sum(), 4),
                        "multi_country": int((customers["countries_seen"] > 1).sum()), "budget": budget, "budget_share": BUDGET_SHARE,
                        "horizon_days": HORIZON_DAYS, "concentration": {k: round(float(v), 4) for k, v in stretch.concentration(test, budget).items()}}
    (APP_DATA / "results.json").write_text(json.dumps(results, indent=1, default=str), encoding="utf-8")
    site.build()
    print("C/D. written to reports/ and app/data/")


if __name__ == "__main__":
    main()
