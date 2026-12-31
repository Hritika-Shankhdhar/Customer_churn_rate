"""Hosts the website on Streamlit. The page is one ready-made file, so nothing is calculated here."""
from pathlib import Path

import streamlit as st

st.set_page_config(page_title="Customers worth saving", page_icon="🟠", layout="wide")
st.markdown("""<style>
header[data-testid="stHeader"], footer {display: none}
.block-container {padding: 0 !important; max-width: none !important}
[data-testid="stMainBlockContainer"] [data-testid="stVerticalBlock"] {gap: 0}
.stApp, .stMain {background: #14110f; overflow: hidden}
iframe {height: 100dvh !important; width: 100% !important; display: block; border: 0}
</style>""", unsafe_allow_html=True)
st.iframe(Path(__file__).with_name("site.html"), height=900)
