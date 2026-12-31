"""Download the UCI file once, check it is the exact file we expect, cache as parquet."""
import hashlib
import io
import urllib.request
import zipfile
from concurrent.futures import ProcessPoolExecutor

import pandas as pd

from src.config import DATA_SHA256, DATA_URL, RAW

ZIP = RAW / "online_retail_ii.zip"
CACHE = RAW / "raw.parquet"
SHEETS = ["Year 2009-2010", "Year 2010-2011"]


def _read_sheet(sheet: str) -> pd.DataFrame:
    with zipfile.ZipFile(ZIP) as z:
        df = pd.read_excel(io.BytesIO(z.read("online_retail_II.xlsx")), sheet_name=sheet, engine="calamine")
    df["sheet"] = sheet
    return df


def load_raw() -> pd.DataFrame:
    if CACHE.exists():
        return pd.read_parquet(CACHE)
    RAW.mkdir(parents=True, exist_ok=True)
    if not ZIP.exists():
        urllib.request.urlretrieve(DATA_URL, ZIP)
    digest = hashlib.sha256(ZIP.read_bytes()).hexdigest()
    if digest != DATA_SHA256:
        raise ValueError(f"Downloaded file is not the expected one (sha256 {digest})")
    with ProcessPoolExecutor(2) as pool:
        df = pd.concat(pool.map(_read_sheet, SHEETS), ignore_index=True)
    df.columns = ["invoice", "stock_code", "description", "quantity", "date", "price", "customer_id", "country", "sheet"]
    df["invoice"] = df["invoice"].astype(str).str.strip()
    df["stock_code"] = df["stock_code"].astype(str).str.strip().str.upper()
    df["description"] = df["description"].astype("string")
    df["date"] = pd.to_datetime(df["date"])
    df["customer_id"] = pd.to_numeric(df["customer_id"]).astype("Int64")
    df.to_parquet(CACHE)
    return df


if __name__ == "__main__":
    print(load_raw().shape)
