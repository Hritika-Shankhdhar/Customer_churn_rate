"""Part B: what did we know on the cutoff date, and what happened in the next 90 days?

Features read only sales AND cancellations dated before the cutoff.
Orders placed before the cutoff but cancelled after it are not used at all, as the brief requires.
Labels read only the 90 days from the cutoff.
"""
import numpy as np
import pandas as pd

from src.clean import clean
from src.config import (ACTIVE_DAYS_ONE_ORDER, ACTIVE_DAYS_REPEAT, CUTOFFS, HORIZON_DAYS, LOOKBACK_DAYS,
                        WHOLESALE_ORDER_VALUE, WHOLESALE_PER_MONTH)

DAY = pd.Timedelta(days=1)


def _net_lines(sales, events, start, end, cancels_known_before):
    """Sales in [start, end), minus the cancellations already known at `cancels_known_before`."""
    s = sales[(sales["date"] >= start) & (sales["date"] < end)].copy()
    known = events if cancels_known_before is None else events[events["cancel_date"] < cancels_known_before]
    s["cancelled"] = s["line_id"].map(known.groupby("line_id")["value"].sum()).fillna(0.0)
    s["net"] = s["revenue"] - s["cancelled"]
    return s


def _live_orders(lines):
    """Orders that still have something in them after cancellations."""
    o = lines.groupby(["customer_id", "invoice"]).agg(date=("date", "min"), value=("net", "sum")).reset_index()
    return o[o["value"] > 0.005]


def late_cancelled_orders(sales, events, cutoff):
    """Invoices placed before the cutoff that had anything cancelled on or after it."""
    late = events.loc[events["cancel_date"] >= cutoff, "line_id"]
    return set(sales.loc[(sales["date"] < cutoff) & sales["line_id"].isin(late), "invoice"])


def features(sales, events, cutoff, late_cancels="drop_order", late_orders=None):
    """One row per active customer, from before the cutoff only.

    late_cancels="drop_order" (used): the brief says an order placed before the cutoff but cancelled
    after it can't be used as a feature, so the whole order is left out. `late_orders` is that list of
    invoices; it is worked out here unless the leakage check passes it in.
    Two other readings are kept as sensitivity checks: "drop" leaves out only the cancelled items, and
    "as_known" keeps the order looking normal, because on the cutoff day it did.
    """
    if late_cancels == "drop_order":
        late_orders = late_cancelled_orders(sales, events, cutoff) if late_orders is None else late_orders
        sales = sales[~sales["invoice"].isin(late_orders)]
    known_before = None if late_cancels == "drop" else cutoff
    lines = _net_lines(sales, events, cutoff - LOOKBACK_DAYS * DAY, cutoff, known_before)
    orders = _live_orders(lines)
    g = orders.groupby("customer_id")
    f = pd.DataFrame({
        "recency_days": (cutoff - g["date"].max()) / DAY,
        "orders": g.size(),
        "spend": g["value"].sum(),
        "median_order": g["value"].median(),
        "tenure_days": (cutoff - g["date"].min()) / DAY,
    })
    recent = orders[orders["date"] >= cutoff - 90 * DAY].groupby("customer_id")
    f["spend_90"] = recent["value"].sum()
    f["orders_90"] = recent.size()
    by_customer = lines.groupby("customer_id")
    f["products"] = lines[lines["net"] > 0.005].groupby("customer_id")["stock_code"].nunique()
    f["cancel_share"] = by_customer["cancelled"].sum() / by_customer["revenue"].sum()
    last_country = lines.sort_values(["date", "line_id"]).groupby("customer_id")["country"].last()
    f["is_uk"] = (last_country == "United Kingdom").astype(int)
    f = f.fillna({"spend_90": 0.0, "orders_90": 0, "products": 0, "cancel_share": 0.0})
    # How late is this customer by their own rhythm? One-time buyers have no rhythm, so 0 plus a flag.
    f["one_order"] = (f["orders"] == 1).astype(int)
    gap = (f["tenure_days"] - f["recency_days"]) / (f["orders"] - 1).clip(lower=1)
    f["lateness"] = np.where(f["orders"] > 1, f["recency_days"] / gap.clip(lower=7), 0.0)
    f["is_wholesale"] = ((f["median_order"] >= WHOLESALE_ORDER_VALUE)
                         | (f["spend"] >= WHOLESALE_PER_MONTH * LOOKBACK_DAYS / 30)).astype(int)
    # Known from the calendar alone: does most of the next 90 days fall in Oct-Dec?
    f["q4_ahead"] = int((cutoff + 45 * DAY).quarter == 4)
    return f[is_active(f)].sort_index()


def is_active(f):
    """Repeat buyers count for 180 days after their last order, one-time buyers for 90."""
    limit = np.where(f["orders"] == 1, ACTIVE_DAYS_ONE_ORDER, ACTIVE_DAYS_REPEAT)
    return f["recency_days"] <= limit


def labels(sales, events, cutoff, customers):
    """1 = left: no order in the next 90 days that survived to the end of those 90 days."""
    end = cutoff + HORIZON_DAYS * DAY
    bought = _live_orders(_net_lines(sales, events, cutoff, end, end)).groupby("customer_id")["value"].sum()
    return pd.DataFrame({
        "churned": (~customers.isin(bought.index)).astype(int),
        "future_spend": bought.reindex(customers).fillna(0.0).to_numpy(),
    }, index=customers)


def build_windows(sales, events, late_cancels="drop_order"):
    """All cutoffs stacked, one row per (cutoff, customer)."""
    out = []
    for cutoff in CUTOFFS:
        f = features(sales, events, cutoff, late_cancels)
        out.append(f.join(labels(sales, events, cutoff, f.index)).assign(cutoff=cutoff))
    return pd.concat(out).reset_index()


def check_windows(cutoffs=CUTOFFS, last_date=None):
    """90-day windows must be in time order, never overlap, and be fully inside the data."""
    for a, b in zip(cutoffs, cutoffs[1:]):
        assert a + HORIZON_DAYS * DAY <= b, f"window from {a.date()} overlaps cutoff {b.date()}"
    if last_date is not None:
        assert (cutoffs[-1] + HORIZON_DAYS * DAY).normalize() <= last_date.normalize(), "last window is cut short"


def leakage_check(raw, sales, events, cutoff):
    """THE proof. Delete every raw row dated on or after the cutoff, rerun everything, compare.

    If one feature of one customer moved, it was reading the future. The only thing handed to the
    rebuilt side is the list of late-cancelled orders the brief says to leave out. "as_known" uses no
    such list, so it is checked too: that rebuild knows nothing at all about the future.
    """
    late_orders = late_cancelled_orders(sales, events, cutoff)
    past_sales, past_events, _ = clean(raw[raw["date"] < cutoff])
    changed = {}
    for mode in ("as_known", "drop_order"):
        past = features(past_sales, past_events, cutoff, mode, late_orders)
        full = features(sales, events, cutoff, mode)
        assert full.index.equals(past.index), "deleting the future changed who counts as active"
        changed[mode] = int((~np.isclose(full.to_numpy(float), past.to_numpy(float), rtol=1e-9)).sum())
    end = cutoff + HORIZON_DAYS * DAY
    late = events.merge(sales[["line_id", "date", "customer_id"]], on="line_id")
    late = late[(late["date"] < cutoff) & (late["cancel_date"] >= cutoff)]
    return {"cutoff": cutoff.date(), "window_end": end.date(), "customers_compared": len(full),
            "values_compared": full.size, "values_changed": changed["drop_order"],
            "values_changed_if_orders_kept": changed["as_known"], "late_cancelled_orders_left_out": len(late_orders),
            "late_cancellations": len(late), "late_cancelled_value": round(late["value"].sum(), 2)}
