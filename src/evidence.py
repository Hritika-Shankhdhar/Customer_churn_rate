"""The evidence behind choices the README mentions: python -m src.evidence   (run src.run first)

Only windows before the final test are used, so no choice was made by looking at the final answer.
"""
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

from src.backtest import DAY, _live_orders, _net_lines, build_windows, labels, late_cancelled_orders
from src.config import CLEAN, CUTOFFS, LOOKBACK_DAYS, REPORTS, SEED, TEST_CUTOFF
from src.model import FEATURES, ChurnModel, scores, walk_forward


def who_comes_back(sales, events):
    """Behind the 'active' rule: how many customers return, by how long they have been quiet?"""
    out = []
    for cutoff in CUTOFFS[:-1]:
        used = sales[~sales["invoice"].isin(late_cancelled_orders(sales, events, cutoff))]
        o = _live_orders(_net_lines(used, events, cutoff - LOOKBACK_DAYS * DAY, cutoff, cutoff))
        c = o.groupby("customer_id").agg(last=("date", "max"), orders=("invoice", "size"))
        c["returned"] = 1 - labels(sales, events, cutoff, c.index)["churned"]
        c["days_quiet"] = pd.cut((cutoff - c["last"]) / DAY, [0, 90, 180, 270], labels=["0-90", "91-180", "181-270"])
        c["type"] = c["orders"].eq(1).map({True: "one order", False: "repeat"})
        out.append(c.assign(cutoff=cutoff.date()))
    g = pd.concat(out).groupby(["cutoff", "type", "days_quiet"], observed=True)["returned"]
    return g.agg(customers="size", share_returned="mean").reset_index()


def which_model(windows):
    """Behind the model choice: penalty strength, and boosted trees against logistic regression."""
    rows = []
    for cutoff, train, test in walk_forward(windows[windows["cutoff"] < TEST_CUTOFF]):
        trees = HistGradientBoostingClassifier(learning_rate=0.05, max_iter=120, max_leaf_nodes=8, min_samples_leaf=50,
                                               l2_regularization=5, random_state=SEED).fit(train[FEATURES], train["churned"])
        guesses = {f"logistic, penalty {a:g}": ChurnModel(a).fit(train, train["churned"]).predict(test) for a in (1.0, 10.0, 100.0)}
        guesses["boosted trees"] = trees.predict_proba(test[FEATURES])[:, 1]
        rows += [{"test_from": cutoff.date(), "model": k, **scores(test["churned"], p)} for k, p in guesses.items()]
    t = pd.DataFrame(rows)
    mean = t.groupby("model", sort=False)[["pr_auc", "roc_auc", "brier", "ece"]].mean().reset_index()
    return pd.concat([t, mean.assign(test_from="average")], ignore_index=True)


def cleaning_facts(sales, events):
    """Behind two cleaning notes: how late cancellations come, and whether repeated lines look normal."""
    lag = (events["cancel_date"] - events["line_id"].map(sales.set_index("line_id")["date"])) / DAY
    item = ["invoice", "stock_code"]
    same = sales.duplicated(item + ["quantity", "price", "date"])
    kinds = sales[sales.duplicated(item, keep=False)].groupby(item)["quantity"].nunique()
    return pd.DataFrame([
        ("share of matched cancellations more than 14 days after the sale", (lag > 14).mean()),
        ("median days from sale to cancellation", lag.median()),
        ("identical repeated lines inside one invoice", same.sum()),
        ("revenue in those lines", sales.loc[same, "revenue"].sum()),
        ("invoice items listed twice or more with different quantities", (kinds > 1).sum()),
        ("invoice items listed twice or more with the same quantity", (kinds == 1).sum()),
    ], columns=["fact", "value"])


def main():
    sales, events = (pd.read_parquet(CLEAN / f"{n}.parquet") for n in ("sales", "cancellations"))
    for name, t in [("who_comes_back", who_comes_back(sales, events)), ("model_choice", which_model(build_windows(sales, events))),
                    ("cleaning_facts", cleaning_facts(sales, events))]:
        t.round(4).to_csv(REPORTS / f"evidence_{name}.csv", index=False)
        print(f"\n{name}\n{t.round(3).to_string(index=False)}")


if __name__ == "__main__":
    main()
