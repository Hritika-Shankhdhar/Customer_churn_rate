"""Part D: who gets the offer when money is limited? Used by the pipeline AND the live app."""
import numpy as np
import pandas as pd

POLICIES = {"A": "A. Heuristic", "B": "B. Churn-only", "C": "C. Expected value"}


def expected_value(p, spend, cost, margin, save_rate):
    return p * save_rate * margin * spend - cost


def choose(df, policy, budget, cost, margin, save_rate):
    """Boolean mask of who is targeted. Ties are broken by customer ID so reruns agree."""
    slots = int(budget // cost) if cost > 0 else len(df)
    if policy == "A":
        rank = df["recency_days"].to_numpy(float)
    elif policy == "B":
        rank = df["p_churn"].to_numpy(float)
    elif policy == "C":
        rank = expected_value(df["p_churn"], df["spend_90"], cost, margin, save_rate).to_numpy(float)
    elif policy == "rule_value":       # extra check: the same money formula, fed by the simple rule
        rank = expected_value(df["p_rule"], df["spend_90"], cost, margin, save_rate).to_numpy(float)
    elif policy == "top_spenders":     # extra check: no prediction at all
        rank = df["spend_90"].to_numpy(float)
    else:
        raise ValueError(policy)
    order = np.lexsort((df["customer_id"].to_numpy(), -rank))[:slots]
    mask = np.zeros(len(df), dtype=bool)
    mask[order] = True
    if policy in ("C", "rule_value"):
        mask &= rank > 0
    return mask


def customer_profit(df, cost, margin, save_rate):
    """What an offer to each customer was really worth.

    The offer always costs money. It only earns when the customer truly was leaving, and
    then it works `save_rate` of the time and keeps their usual 90-day spend.
    """
    return df["churned"] * save_rate * margin * df["spend_90"] - cost


def evaluate(df, policy, budget, cost, margin, save_rate):
    mask = choose(df, policy, budget, cost, margin, save_rate)
    net, spent = float(customer_profit(df, cost, margin, save_rate)[mask].sum()), float(mask.sum() * cost)
    return {"policy": policy, "targeted": int(mask.sum()), "offer_cost": spent, "net_profit": net,
            "roi": net / spent if spent else 0.0,
            "really_leaving": float(df["churned"][mask].mean()) if mask.any() else 0.0}
