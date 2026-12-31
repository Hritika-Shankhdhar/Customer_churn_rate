"""The websites do their sums in JavaScript. They must match Python, customer by customer."""
import json
import shutil
import subprocess

import pandas as pd
import pytest

from src.config import APP_DATA, COST, MARGIN, ROOT, SAVE_RATE
from src.policy import choose, evaluate
from src.site import next_data

SETTINGS = [(3405, 15, 0.30, 0.25), (1000, 15, 0.30, 0.25), (15000, 1, 0.60, 0.60), (3405, 15, 0.30, 0.08), (300, 50, 0.05, 0.01)]
JS = """
let t = ""; process.stdin.on("data", d => t += d).on("end", async () => {
  const {evaluatePolicy} = await import(process.argv[1]);
  const {windows, settings} = JSON.parse(t), out = [];
  for (const w of windows) for (const [budget, cost, margin, save] of settings) for (const k of "ABC") {
    const r = evaluatePolicy(w, k, {budget, cost, margin, save}); out.push([r.net, r.roi, r.picked.map(i => w.id[i]).sort((a, b) => a - b)]); }
  console.log(JSON.stringify(out)); });"""


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
@pytest.mark.parametrize("script", ["app/web/policy.js", "app/website/lib/policy.ts"])
def test_website_and_python_agree(script):
    preds = pd.read_csv(APP_DATA / "predictions.csv")
    frames = [d.reset_index(drop=True) for _, d in preds.groupby("cutoff")]
    windows = [{"id": d["customer_id"].tolist(), "p": d["p_churn"].tolist(), "spend90": d["spend_90"].tolist(),
                "recency": d["recency_days"].tolist(), "left": d["churned"].tolist()} for d in frames]
    run = subprocess.run(["node", "-e", JS, (ROOT / script).as_uri()], input=json.dumps({"windows": windows, "settings": SETTINGS}),
                         capture_output=True, text=True, check=True)
    answers = iter(json.loads(run.stdout))
    for d in frames:
        for s in SETTINGS:
            for k in "ABC":
                net, roi, ids = next(answers)
                truth = evaluate(d, k, *s)
                assert net == pytest.approx(truth["net_profit"], abs=1e-6)
                assert roi == pytest.approx(truth["roi"], abs=1e-9)
                assert ids == sorted(d["customer_id"][choose(d, k, *s)])


def test_next_site_has_the_latest_data():
    data = json.loads((ROOT / "app/website/public/data.json").read_text(encoding="utf-8"))
    assert data == json.loads(json.dumps(next_data()))


def test_website_starts_from_the_briefs_defaults():
    text = (ROOT / "app/website/lib/policy.ts").read_text(encoding="utf-8")
    assert (COST, MARGIN, SAVE_RATE) == (15, 0.30, 0.25)
    assert "DEAL = { cost: 15, margin: 0.3, save: 0.25 }" in text
