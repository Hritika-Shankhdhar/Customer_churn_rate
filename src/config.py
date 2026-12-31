"""Every number a reviewer might question lives here, in one place."""
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
CLEAN = ROOT / "data" / "clean"
REPORTS = ROOT / "reports"
APP_DATA = ROOT / "app" / "data"

DATA_URL = "https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip"
DATA_SHA256 = "572e36277c2390fbfde10664750731e0a86f55e33470d91919085f0408e67bfb"

HORIZON_DAYS = 90
LOOKBACK_DAYS = 270  # same length of history for every cutoff, so windows are comparable
# Each 90-day window ends on the day the next one begins, so none overlap.
# The first one covers Q4 2010, so the model has seen a Christmas season before the Q4 2011 test.
CUTOFFS = [pd.Timestamp(d) for d in ("2010-09-15", "2010-12-14", "2011-03-14", "2011-06-12", "2011-09-10")]
TEST_CUTOFF = CUTOFFS[-1]

# Who is still a customer we could lose? Repeat buyers come back after long gaps, one-time buyers rarely do.
ACTIVE_DAYS_REPEAT = 180
ACTIVE_DAYS_ONE_ORDER = 90

# Wholesale = a typical order of 1,000+, or 1,000+ a month on average.
WHOLESALE_ORDER_VALUE = 1000
WHOLESALE_PER_MONTH = 1000

# Business defaults given in the brief. The data is in pounds, so 15 is treated as 15 pounds.
COST, MARGIN, SAVE_RATE = 15.0, 0.30, 0.25
BUDGET_SHARE = 0.10

SEED = 42
