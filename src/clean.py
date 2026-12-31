"""Part A: turn the raw file into clean sales, dated cancellations and one row per customer.

Every raw row ends up in exactly one bucket (kept, or removed for one named reason),
so rows and revenue must add back to the raw totals. `check_totals` enforces that.
"""
import pandas as pd

from src.config import CLEAN, REPORTS, WHOLESALE_ORDER_VALUE, WHOLESALE_PER_MONTH
from src.load import load_raw

# Lines that are not a customer buying a product.
ADMIN_CODES = {"POST", "DOT", "C2", "C3", "D", "S", "B", "BANK CHARGES", "AMAZONFEE", "CRUK",
               "ADJUST", "ADJUST2", "TEST001", "TEST002"}
FIRST_SHEET = "Year 2009-2010"
MONTHS_IN_FILE = 24


def label_rows(raw: pd.DataFrame) -> pd.Series:
    """Give each row one reason. Order matters: the first rule that fits wins."""
    first = set(raw.loc[raw["sheet"] == FIRST_SHEET, "invoice"])
    repeated = (raw["sheet"] != FIRST_SHEET) & raw["invoice"].isin(first)
    reason = pd.Series("kept_sale", index=raw.index)
    # Assigned from last rule to first, so earlier rules overwrite later ones.
    reason[raw["invoice"].str.startswith("C") | (raw["quantity"] < 0)] = "cancellation"
    reason[raw["stock_code"].isin(ADMIN_CODES)] = "admin_line"
    reason[raw["price"] <= 0] = "zero_price"
    reason[raw["customer_id"].isna()] = "missing_customer_id"
    reason[repeated] = "repeated_in_both_sheets"
    return reason


def match_cancellations(sales: pd.DataFrame, cancels: pd.DataFrame) -> pd.DataFrame:
    """Tie each cancelled line to the most recent earlier sale of the same item to the same customer.

    Works strictly forward in time: a match only ever uses sales made before the cancellation.
    Hand-typed refunds (code "M") carry no product code, so they match on the exact amount.
    Returns one row per match: line_id, cancel_date, qty, value (value is positive money).
    """
    left = sales["quantity"].to_dict()
    price, date = sales["price"].to_dict(), sales["date"].to_dict()
    qty = sales["quantity"].to_dict()
    has_cancel = sales[sales["customer_id"].isin(cancels["customer_id"].unique())].sort_values(["date", "line_id"])
    by_item = has_cancel.groupby(["customer_id", "stock_code"])["line_id"].apply(list).to_dict()
    by_customer = has_cancel.groupby("customer_id")["line_id"].apply(list).to_dict()

    out = []
    for c in cancels.sort_values(["date", "line_id"]).itertuples():
        need = -c.quantity
        for line in reversed(by_item.get((c.customer_id, c.stock_code), [])):
            if need <= 0:
                break
            if date[line] > c.date or left[line] <= 0 or c.price > price[line] + 1e-9:
                continue
            take = min(need, left[line])
            left[line] -= take
            need -= take
            out.append((c.line_id, line, c.date, take, take * c.price))
        if need == -c.quantity and c.stock_code == "M":
            amount = need * c.price
            for line in reversed(by_customer.get(c.customer_id, [])):
                if date[line] <= c.date and left[line] == qty[line] and abs(qty[line] * price[line] - amount) < 0.005:
                    out.append((c.line_id, line, c.date, left[line], amount))
                    left[line] = 0
                    break
    return pd.DataFrame(out, columns=["cancel_line_id", "line_id", "cancel_date", "qty", "value"])


def clean(raw: pd.DataFrame):
    """Return (sales, cancel_events, labelled raw rows)."""
    raw = raw.reset_index(drop=True).copy()
    raw["line_id"] = raw.index
    raw["revenue"] = raw["quantity"] * raw["price"]
    raw["reason"] = label_rows(raw)
    keep = ["line_id", "invoice", "stock_code", "quantity", "date", "price", "customer_id", "country", "revenue"]
    sales = raw.loc[raw["reason"] == "kept_sale", keep].copy()
    sales["customer_id"] = sales["customer_id"].astype("int64")
    cancels = raw.loc[raw["reason"] == "cancellation", keep].copy()
    cancels["customer_id"] = cancels["customer_id"].astype("int64")
    return sales, match_cancellations(sales, cancels), raw


def customer_table(sales: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    """One row per customer over the whole file. For reporting only: the model never reads this."""
    s = sales.copy()
    s["cancelled"] = s["line_id"].map(events.groupby("line_id")["value"].sum()).fillna(0.0)
    s["net"] = s["revenue"] - s["cancelled"]
    s["q4"] = s["net"].where(s["date"].dt.quarter == 4, 0.0)
    orders = s.groupby(["customer_id", "invoice"])["net"].sum().reset_index()
    live = orders[orders["net"] > 0.005].groupby("customer_id")["net"]
    g = s.sort_values(["date", "line_id"]).groupby("customer_id")
    t = pd.DataFrame({
        "first_order": g["date"].min(),
        "last_order": g["date"].max(),
        "orders": live.size(),
        "gross_revenue": g["revenue"].sum(),
        "cancelled_revenue": g["cancelled"].sum(),
        "net_revenue": g["net"].sum(),
        "median_order_value": live.median(),
        "q4_revenue": g["q4"].sum(),
        "country": g["country"].last(),          # several countries: keep the latest one
        "countries_seen": g["country"].nunique(),
    })
    t["orders"] = t["orders"].fillna(0).astype(int)
    t["median_order_value"] = t["median_order_value"].fillna(0.0)
    t["is_wholesale"] = (t["median_order_value"] >= WHOLESALE_ORDER_VALUE) | (
        t["net_revenue"] >= WHOLESALE_PER_MONTH * MONTHS_IN_FILE)
    money = ["gross_revenue", "cancelled_revenue", "net_revenue", "median_order_value", "q4_revenue"]
    t[money] = t[money].round(2)
    return t.reset_index()


def quality_report(raw: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    """The audit trail: from raw totals to clean totals, one line per reason."""
    g = raw.groupby("reason")["revenue"].agg(["size", "sum"])
    matched = events["value"].sum()
    rows = [("Raw file", len(raw), raw["revenue"].sum())]
    for key, text in [
        ("repeated_in_both_sheets", "Removed: same sale in both sheets (1-9 Dec 2010)"),
        ("missing_customer_id", "Removed: no customer ID"),
        ("zero_price", "Removed: price is zero"),
        ("admin_line", "Removed: not a product (postage, fees, tests)"),
    ]:
        rows.append((text, -g.loc[key, "size"], 0.0 - g.loc[key, "sum"]))
    c = g.loc["cancellation"]
    # Cancellation rows go, but the money of matched ones stays, subtracted from its sale.
    rows.append(("Removed: cancellation rows (refund subtracted from its sale)", -c["size"], 0.0))
    rows.append(("Removed: refunds whose original sale is not in the file", 0, -(c["sum"] + matched)))
    rows.append(("Clean file", (raw["reason"] == "kept_sale").sum(), g.loc["kept_sale", "sum"] - matched))
    return pd.DataFrame(rows, columns=["step", "rows", "revenue"])


def check_totals(report: pd.DataFrame, customers: pd.DataFrame) -> None:
    """Stop the pipeline if anything fails to add up, to the penny."""
    body, final = report.iloc[:-1], report.iloc[-1]
    assert body["rows"].sum() == final["rows"], "rows do not reconcile"
    assert abs(body["revenue"].sum() - final["revenue"]) < 0.01, "revenue does not reconcile"
    assert customers["customer_id"].is_unique, "customer table has repeated customers"
    # The table is rounded to pennies per customer, so allow half a penny each.
    assert abs(customers["net_revenue"].sum() - final["revenue"]) < 0.005 * len(customers), "customer table does not reconcile"


def run():
    sales, events, raw = clean(load_raw())
    customers, report = customer_table(sales, events), quality_report(raw, events)
    check_totals(report, customers)
    CLEAN.mkdir(parents=True, exist_ok=True)
    REPORTS.mkdir(exist_ok=True)
    customers.to_csv(CLEAN / "customers.csv", index=False)
    report.round(2).to_csv(REPORTS / "data_quality.csv", index=False)
    return sales, events, raw, customers, report


if __name__ == "__main__":
    print(run()[-1].to_string(index=False, float_format=lambda v: f"{v:,.2f}"))
