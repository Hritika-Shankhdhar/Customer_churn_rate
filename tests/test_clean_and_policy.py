import pandas as pd
from conftest import make_raw

from src.clean import check_totals, clean, customer_table, quality_report
from src.policy import choose, customer_profit, evaluate


def test_totals_reconcile_with_every_kind_of_bad_row():
    raw = make_raw([("1", "10001", 10, "2010-01-01", 5.0, 1), ("C1", "10001", -4, "2010-01-20", 5.0, 1),
                    ("C9", "10009", -2, "2010-01-02", 3.0, 1), ("2", "POST", 1, "2010-01-01", 18.0, 1),
                    ("3", "10001", 1, "2010-01-01", 5.0, None), ("4", "10001", 1, "2010-01-01", 0.0, 1)])
    again = raw.iloc[[0]].assign(sheet="Year 2010-2011")
    raw = pd.concat([raw, again], ignore_index=True)
    sales, events, labelled = clean(raw)
    report, customers = quality_report(labelled, events), customer_table(sales, events)
    check_totals(report, customers)
    assert report.iloc[-1]["rows"] == 1 and report.iloc[-1]["revenue"] == 30.0


def test_cancellation_never_matches_a_later_sale():
    raw = make_raw([("C1", "10001", -5, "2010-01-01", 5.0, 1), ("1", "10001", 5, "2010-02-01", 5.0, 1)])
    assert clean(raw)[1].empty


DF = pd.DataFrame({"customer_id": [1, 2, 3, 4], "recency_days": [170, 20, 50, 5], "p_churn": [0.9, 0.6, 0.7, 0.1],
                   "spend_90": [0.0, 1000.0, 100.0, 400.0], "churned": [1, 1, 1, 0]})


def test_each_policy_picks_by_its_own_rule():
    pick = {k: DF["customer_id"][choose(DF, k, 15, 15, 0.3, 0.25)].tolist() for k in "ABC"}
    assert pick == {"A": [1], "B": [1], "C": [2]}


def test_expected_value_stops_at_zero_even_with_money_left():
    assert choose(DF, "C", 9999, 15, 0.3, 0.25).sum() == 1
    assert choose(DF, "A", 9999, 15, 0.3, 0.25).sum() == 4


def test_profit_matches_hand_calculation():
    assert customer_profit(DF, 15, 0.3, 0.25).tolist() == [-15.0, 60.0, -7.5, -15.0]
    r = evaluate(DF, "C", 15, 15, 0.3, 0.25)
    assert r["net_profit"] == 60.0 and r["roi"] == 4.0
