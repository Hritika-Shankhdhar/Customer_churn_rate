"""The proof that no feature reads the future."""
import pandas as pd
import pytest
from conftest import make_raw

from src import backtest
from src.backtest import check_windows, features, labels, late_cancelled_orders, leakage_check
from src.clean import clean
from src.config import CUTOFFS
from src.model import walk_forward

T = pd.Timestamp("2011-01-01")


def test_deleting_the_future_changes_no_feature(shop):
    sales, events, _ = clean(shop)
    result = leakage_check(shop, sales, events, T)
    assert result["values_changed"] == 0
    assert result["values_changed_if_orders_kept"] == 0
    assert result["customers_compared"] > 20
    assert result["late_cancelled_orders_left_out"] > 0, "the fixture must contain the hard case"


def test_the_check_catches_a_real_leak(shop, monkeypatch):
    """A test that can never fail proves nothing, so put a leak in on purpose: read sales 30 days past the cutoff."""
    sales, events, _ = clean(shop)
    honest = backtest._net_lines
    monkeypatch.setattr(backtest, "_net_lines", lambda s, e, start, end, known: honest(s, e, start, end + pd.Timedelta(days=30), known))
    try:
        assert leakage_check(shop, sales, events, T)["values_changed"] > 0
    except AssertionError as error:
        assert "deleting the future" in str(error)


def test_order_cancelled_after_the_cutoff_is_not_used():
    """The brief: placed before the cutoff, cancelled after it, so it can't be a feature. Even one cancelled item counts."""
    raw = make_raw([("1", "10001", 10, "2010-12-20", 5.0, 7), ("1", "10003", 1, "2010-12-20", 9.0, 7),
                    ("C1", "10001", -10, "2011-01-05", 5.0, 7), ("2", "10002", 1, "2010-12-10", 8.0, 7)])
    sales, events, _ = clean(raw)
    assert late_cancelled_orders(sales, events, T) == {"1"}
    f = features(sales, events, T).loc[7]
    assert (f["orders"], f["spend"], f["products"], f["cancel_share"]) == (1, 8.0, 1, 0.0)
    assert features(sales, events, T, late_cancels="as_known").loc[7, "spend"] == 67.0     # the other reading


def test_early_cancellation_is_removed_from_features():
    raw = make_raw([("1", "10001", 10, "2010-12-01", 5.0, 7), ("C1", "10001", -4, "2010-12-05", 5.0, 7)])
    sales, events, _ = clean(raw)
    assert features(sales, events, T).loc[7, "spend"] == 30.0


def test_label_window_starts_at_cutoff_and_ends_before_day_90():
    raw = make_raw([("1", "10001", 1, "2010-12-20", 5.0, c) for c in (1, 2, 3, 4)]
                   + [("2", "10001", 1, "2011-01-01 00:00", 5.0, 1), ("3", "10001", 1, "2011-03-31 23:59", 5.0, 2),
                      ("4", "10001", 1, "2011-04-01 00:00", 5.0, 3),
                      ("5", "10001", 1, "2011-02-01", 5.0, 4), ("C5", "10001", -1, "2011-02-02", 5.0, 4)])
    sales, events, _ = clean(raw)
    y = labels(sales, events, T, pd.Index([1, 2, 3, 4]))["churned"]
    assert y.tolist() == [0, 0, 1, 1]      # 3 came back too late; 4 only made a cancelled order


def test_windows_do_not_overlap_and_training_is_always_earlier():
    check_windows()
    with pytest.raises(AssertionError):
        check_windows([pd.Timestamp("2011-01-01"), pd.Timestamp("2011-02-01")])
    w = pd.DataFrame({"cutoff": CUTOFFS})
    for cutoff, train, _ in walk_forward(w):
        assert (train["cutoff"] + pd.Timedelta(days=90)).max() <= cutoff
