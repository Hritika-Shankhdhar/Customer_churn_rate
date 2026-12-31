"""Give both websites their pre-computed data: app/site.html (one file) and app/website/public/data.json (Next.js)."""
import json

import pandas as pd

from src.config import APP_DATA, ROOT
from src.model import FEATURES

WEB = ROOT / "app" / "web"


def site_data():
    preds = pd.read_csv(APP_DATA / "predictions.csv", dtype={"cutoff": str})
    results = json.loads((APP_DATA / "results.json").read_text(encoding="utf-8"))
    windows = {}
    for cutoff, d in preds.groupby("cutoff"):
        windows[cutoff[:10]] = {
            "id": d["customer_id"].tolist(), "p": d["p_churn"].tolist(), "spend90": d["spend_90"].round(2).tolist(),
            "recency": d["recency_days"].tolist(), "left": d["churned"].tolist(), "orders": d["orders"].tolist(),
            "uk": d["is_uk"].tolist(), "wholesale": d["is_wholesale"].tolist(),
            "why": [d[f"why_{f}"].round(2).tolist() for f in FEATURES]}
    facts = results.pop("facts")
    shown = ["policies", "metrics", "reliability", "bootstrap", "break_even", "slices", "data_quality", "leakage_check", "monthly_revenue"]
    return {"facts": facts, "windows": windows, "results": {k: results[k] for k in shown}}


def next_data():
    """The Next.js site needs less, so it gets a smaller file."""
    data, order = site_data(), ["2010-12-14", "2011-03-14", "2011-06-12", "2011-09-10"]
    keep = ("id", "p", "spend90", "recency", "left", "orders", "why")
    budgets = {r["test_from"][:10]: r["budget"] for r in data["results"]["policies"]}
    final = {m["method"]: m["roc_auc"] for m in data["results"]["metrics"] if m["test_from"][:10] == order[-1]}
    return {"windows": [{"date": d, "budget": budgets[d], **{k: data["windows"][d][k] for k in keep}} for d in order],
            "features": FEATURES,
            "facts": {"raw": data["facts"]["raw_rows"], "clean": data["facts"]["clean_rows"],
                      "checked": sum(r["values_compared"] for r in data["results"]["leakage_check"]),
                      "changed": sum(r["values_changed"] for r in data["results"]["leakage_check"]),
                      "model": final["Logistic model"], "rule": final["Recency rule"]}}


def build():
    public = ROOT / "app" / "website" / "public"
    if public.exists():
        (public / "data.json").write_text(json.dumps(next_data(), separators=(",", ":")), encoding="utf-8")
    page = (WEB / "index.html").read_text(encoding="utf-8")
    parts = {"/*STYLE*/": (WEB / "style.css").read_text(encoding="utf-8"),
             "/*DATA*/null": json.dumps(site_data(), separators=(",", ":")).replace("</", "<\\/"),
             "/*POLICY*/": (WEB / "policy.js").read_text(encoding="utf-8"),
             "/*APP*/": (WEB / "app.js").read_text(encoding="utf-8")}
    for mark, text in parts.items():
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    (ROOT / "app" / "site.html").write_text(page, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
