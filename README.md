# Which customers are worth saving?

An online shop can afford to send a retention offer to about 10% of its customers. This project cleans two years of real
sales, predicts who is about to leave, and works out who is worth the money.

**Live app:** _add link after deployment_

## The answer

> Use Policy C, expected value: send offers only where the chance of leaving times the money at stake is more than the offer costs. On the final test window (10 Sep to 8 Dec 2011), 223 offers costing £3,345 would have returned a net profit of £3,670, while targeting by days since last purchase would have lost £3,345 and targeting by churn risk alone would have lost £2,188. The biggest risk is the assumed 25% save rate: if the offer truly wins back fewer than about 12% of leaving customers it loses money, so test it on a small random group first.

Net profit in every window tested, not just the best one (default settings, budget = 10% of active customers):

| Window starts | Really left | A. Heuristic | B. Churn-only | **C. Expected value** | Rule + money | Top spenders |
|---|---|---|---|---|---|---|
| 14 Dec 2010 | 63% | −£4,695 | −£540 | **£18,201** | £15,028 | £14,387 |
| 14 Mar 2011 | 49% | −£3,660 | −£2,541 | **£4,148** | £2,434 | £2,025 |
| 12 Jun 2011 | 47% | −£3,465 | −£1,353 | **£7,049** | £4,333 | £4,171 |
| **10 Sep 2011 (final test)** | 33% | −£3,345 | −£2,188 | **£3,670** | £1,459 | £1,261 |

ROI on the final test: A −100%, B −65%, **C +110%** (all windows in `reports/policies.csv`).

The last two columns are extra checks. *Rule + money* puts a simple recency rule into the same formula, and *Top spenders*
uses no prediction. Most of the gain over A and B comes from counting money at all. The model then adds more on top.

Policy A loses its whole budget by construction: the customers away longest spent nothing in the last 90 days, and that is
the value the brief tells us to protect. It is a weak opponent, which is why the extra checks are there.

## Run it

Python 3.12.

```
pip install -r requirements.txt
python -m src.run                         # downloads the data, rebuilds everything (2 to 3 minutes)
python -m src.evidence                    # optional: the checks behind the modelling choices
python -m pytest                          # 15 tests (two need Node.js 22.18+, otherwise they are skipped)
```

**The website** needs [Node.js](https://nodejs.org) 22.18 or newer. On Windows, double-click `start-website.bat`. Or:

```
cd app/website
npm install
npm run dev                               # then open http://localhost:3000
npm run build                             # makes plain files in app/website/out, ready for any static host
```

The first, simpler version of the site still runs with `streamlit run app/streamlit_app.py`.

| Path | What it does |
|---|---|
| `src/config.py` | Every date, threshold and assumption |
| `src/clean.py` | Part A: cleaning, matching cancellations, reconciliation |
| `src/backtest.py` | Part B: features, labels, leakage check |
| `src/model.py` | Part C: recency rule, logistic regression, metrics |
| `src/policy.py` | Part D: the three policies |
| `src/stretch.py` | Calibration, bootstrap, break-even, drift, slices |
| `data/clean/customers.csv` | The clean customer table, one row per customer |
| `src/evidence.py` | The numbers behind the "active" rule, the model choice and two cleaning notes |
| `app/website/` | The website: Next.js, GSAP and Lenis for motion, Three.js for the coins |
| `app/website/app/calculator/` | The full calculator on its own page, `/calculator` |
| `app/website/lib/policy.ts` | The three policies again, so sliders respond instantly in the browser |
| `src/site.py` | Gives both websites their results |
| `app/web/` | The first version of the site: HTML, CSS and JavaScript, no libraries |
| `app/streamlit_app.py` | Hosts `app/site.html` on Streamlit |
| `reports/` | Every result as CSV, plus the reliability chart |

## The app

One page with pre-computed predictions and no server. Every coin is a real customer from the final test window. As you
scroll, the same coins form a wall, drop out if they left, and become the map; choosing a policy lights up who gets an
offer. The policy arithmetic runs in the browser (`app/website/lib/policy.ts`). `tests/test_site.py` checks that both
websites pick the same customers, with the same profit and ROI, as `src/policy.py` in 60 combinations of window, settings and policy.

The calculator page (`/calculator`) has everything the brief asks the app for: sliders for budget, offer cost, margin and save
rate; net profit and ROI for policies A, B and C, updated live; and a lookup for any test customer with their chance of
leaving, expected value, and Target or Skip. The lookup follows the sliders.

## A. Cleaning

| Step | Rows | Revenue |
|---|---|---|
| Raw file | 1,067,371 | £19,287,250.57 |
| Same sale in both sheets (1-9 Dec 2010) | −22,523 | −£377,488.45 |
| No customer ID | −235,287 | −£2,566,093.08 |
| Price is zero | −70 | £0.00 |
| Not a product (postage, fees, tests) | −2,554 | −£117,099.77 |
| Cancellation rows (refund subtracted from its sale) | −18,040 | £0.00 |
| Refunds whose original sale is not in the file | 0 | +£254,245.62 |
| **Clean file** | **788,897** | **£16,480,814.89** |

The pipeline stops if either column fails to add up.

- **Missing IDs:** removed, because a customer cannot be followed without one. Conclusions cover identified customers only.
- **Cancellations:** each is matched to the latest earlier sale of the same item to the same customer, and keeps its own date. 43% come more than two weeks after the sale.
- **Wholesale buyers:** kept and flagged (typical order of £1,000+, or £1,000+ a month on average). They are 4% of customers and 38% of revenue, so deleting them would delete the business. Money features go through a log so they do not dominate the model.
- **Several countries:** 12 customers in the clean data. Each stays one customer, with their latest country.
- **Q4:** sales peak every autumn. The first training window covers Q4 2010, so the model has seen one Christmas before being tested on the next.
- **A sixth trap:** the two Excel sheets overlap for nine days. Stacking them counts £377,488 twice.
- **Kept on purpose:** 11,622 identical lines within one invoice (£57,299). The same item also often appears twice with different quantities, so repeated lines look like normal till behaviour.

## B. Backtest

Five cutoffs: 15 Sep 2010, 14 Dec 2010, 14 Mar, 12 Jun and 10 Sep 2011. Each predicts the next 90 days, and no windows
overlap. Each window is tested with a model trained only on earlier ones, so four are tested.

**The leakage check** (`leakage_check` in `src/backtest.py`): delete every raw row dated on or after the cutoff, rerun the
cleaning and features from scratch, and compare with the features built from the full file. All 172,858 values matched.
`tests/test_leakage.py` repeats this on synthetic data and also confirms the check fails when a leak is put in on purpose.

**Late cancellations:** the brief says an order placed before the cutoff but cancelled after it can't be used as a pre-cutoff
feature. So any order with something cancelled on or after the cutoff is left out of the features completely, 416 to 513
orders per cutoff.

Which orders those are is only known later, so this list is the one thing the leakage check hands to the rebuilt side. The
check is therefore also run with those orders kept and their cancellation hidden, where the rebuild knows nothing at all about
the future. That gives 0 differences too.

The conclusion does not depend on the reading. On the final window Policy C makes £3,670 with the whole order left out (used
here), £3,894 with only the cancelled items left out, and £3,932 with the order kept, and it is profitable in every window
each way (`reports/late_cancellations.csv`). To switch, pass `"drop"` or `"as_known"` to `build_windows`.

**Who counts as active:** repeat customers who ordered in the last 180 days, and one-order customers who ordered in the
last 90. In the windows before the final test, 23-58% of repeat buyers who had been quiet for three to six months came
back, against 11-41% of one-time buyers (`reports/evidence_who_comes_back.csv`).

**Left (churned)** means no order in the next 90 days that survived cancellation within those 90 days.

## C. Model against rule

| Window | Method | PR-AUC | ROC-AUC | Brier |
|---|---|---|---|---|
| 14 Dec 2010 | Rule / Model | 0.732 / **0.799** | 0.644 / **0.746** | 0.316 / **0.281** |
| 14 Mar 2011 | Rule / Model | 0.602 / **0.693** | 0.626 / **0.752** | 0.243 / **0.217** |
| 12 Jun 2011 | Rule / Model | 0.564 / **0.691** | 0.613 / **0.745** | 0.243 / **0.209** |
| 10 Sep 2011 | Rule / Model | 0.404 / **0.538** | 0.594 / **0.736** | 0.241 / **0.188** |

PR-AUC should be compared with the share who really left, which falls from 63% to 33%.

The model is logistic regression with an L2 penalty. Gradient-boosted trees were tried on the three earlier windows and
were not better overall (average PR-AUC 0.720 against 0.728), so the simpler model stayed (`reports/evidence_model_choice.csv`).

![Reliability chart](reports/reliability.png)

## Stretch

- **Calibration:** Platt scaling, fitted on one window and tested on the next, improved ECE twice (0.161 to 0.131, 0.136 to 0.027) and **hurt it on the final window (0.016 to 0.060)**. It learned from summer and was applied to Christmas. The shipped model is therefore not recalibrated.
- **Bootstrap (2,000 redraws):** Policy C's 95% interval is £1,925 to £5,498. Its lead over *Rule + money* is £1,007 to £3,166. This covers which customers we happened to see, not doubt about the save rate.
- **Break-even heatmap:** in the app and `reports/break_even.csv`. The real save rate must be at least 11.9%.
- **Drift:** customer features barely move (PSI under 0.05), except time since first order (0.19 against the past, 0.23 for Q4 against the rest). The churn rate itself does move: 33% in Q4 windows against 47-63% otherwise.
- **Slices:** ROC-AUC is 0.82 for wholesale and 0.73 for repeat customers, but only 0.56 for one-order customers. Treat scores for one-time buyers with care.
- **Explanations:** for a linear model, SHAP values are exactly coefficient × (value − average), so they are calculated directly. The app shows them per customer. They describe the model, not what causes people to leave. The largest one, "Christmas ahead", is the same for every customer in a window, so it moves the overall level and never the ranking. It was learned from a single earlier autumn.

## Limitations

- The save rate, margin and cost are assumptions. No offer was ever sent, so profits are simulated.
- The formula assumes a saved customer would repeat their last 90 days of spend, and that offers to people who were staying anyway earn nothing.
- Only one earlier Christmas was available to learn from.
- Profit is concentrated: 81 of the 223 offers paid off, and five customers bring 43% of the profit.
- The data is in pounds, so the brief's $15 is treated as £15.
- Not attempted: a separate spend model.

## AI use

I used Claude, an AI coding assistant, to help write the code and documentation.
