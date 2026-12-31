"use client";
import { useMemo, useState } from "react";
import type { Data } from "./data";
import { breakEven, DEAL, evaluatePolicy, KEYS } from "./policy";

/** Everything a calculator needs. The landing page and /calculator both use this, so they can never disagree. */
export function useDeal(data: Data) {
  const [season, pickSeason] = useState(3), [deal, setDeal] = useState(DEAL), [budget, putBudget] = useState(data.windows[3].budget);
  const [keepWide, setKeepWide] = useState(false);
  const w = data.windows[season], n = w.id.length, near = Math.ceil(n * 0.3);
  const offers = Math.min(n, Math.floor(budget / deal.cost + 1e-9));       // you can't send more offers than there are customers
  // The graph shows the first 30% of customers, or everyone once the budget goes further than that.
  const wide = keepWide || offers > near, max = wide ? n : near;
  const results = useMemo(() => KEYS.map((k) => evaluatePolicy(w, k, { ...deal, budget: offers * deal.cost }, undefined, offers)), [w, deal, offers]);
  return {
    w, season, deal, setDeal, budget, offers, max, results,
    even: breakEven(w, results[2].picked, deal),
    setBudget: (v: number) => { putBudget(v); setKeepWide(false); },
    // dragging keeps the same scale, so the graph never jumps under your finger
    setOffers: (v: number) => { putBudget(Math.min(max, Math.max(1, Math.round(v))) * deal.cost); setKeepWide(wide); },
    setSeason: (i: number) => { pickSeason(i); putBudget(data.windows[i].budget); setKeepWide(false); },
    reset: () => { setDeal(DEAL); putBudget(w.budget); setKeepWide(false); },
  };
}
export type DealState = ReturnType<typeof useDeal>;
