import numpy as np
import pandas as pd
import pytest


def make_raw(rows):
    """rows: (invoice, item, qty, date, price, customer)"""
    df = pd.DataFrame(rows, columns=["invoice", "stock_code", "quantity", "date", "price", "customer_id"])
    df["date"] = pd.to_datetime(df["date"], format="mixed")
    df["customer_id"] = df["customer_id"].astype("Int64")
    return df.assign(country="United Kingdom", sheet="Year 2009-2010", description="x")


@pytest.fixture
def shop():
    """A small random shop with sales and cancellations on both sides of the cutoff."""
    rng = np.random.default_rng(0)
    start, rows = pd.Timestamp("2010-06-01"), []
    for i in range(1500):
        when = start + pd.Timedelta(hours=int(rng.integers(0, 24 * 330)))
        cust, item, qty, price = int(rng.integers(1, 80)), f"1000{rng.integers(0, 9)}", int(rng.integers(1, 20)), float(rng.integers(1, 9))
        rows.append((f"{i}", item, qty, when, price, cust))
        if rng.random() < 0.25:
            rows.append((f"C{i}", item, -qty, when + pd.Timedelta(days=int(rng.integers(0, 60))), price, cust))
    return make_raw(rows)
