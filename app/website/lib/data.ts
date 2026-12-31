import type { Win } from "./policy";

export type Data = {
  windows: Win[]; features: string[];
  facts: { raw: number; clean: number; checked: number; changed: number; model: number; rule: number };
};

let loading: Promise<Data> | null = null;
/** Fetched once, then shared by both pages. */
export function loadData() {
  loading ??= fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/data.json`).then((r) => {
    if (!r.ok) throw new Error(`data.json: ${r.status}`);
    return r.json() as Promise<Data>;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

export const INK = "#161a19", PALE = "#f4f3ee", STONE = "#c5cac6";
export const LIGHT = { A: "#2a46e8", B: "#a03a78", C: "#e8540a" };   // policy colours on stone
export const DARK = { A: "#4c8fd6", B: "#c2558f", C: "#e8792f" };    // and on ink
/** Profit for each pound spent: +110% means £1.10 of profit per £1. */
export const roi = (r: { roi: number; picked: number[] }) => (r.picked.length ? `ROI ${r.roi < 0 ? "−" : "+"}${Math.abs(Math.round(r.roi * 100))}%` : "No offers");
export const POLICY_NAME = { A: "A. Heuristic", B: "B. Churn-only", C: "C. Expected value" };
export const SEASON = ["Winter 10", "Spring 11", "Summer 11", "Autumn 11"];

export const pounds = (v: number) => (Math.round(v) < 0 ? "−£" : "£") + Math.abs(Math.round(v)).toLocaleString("en-GB");
/** Short form for tight spaces: £450, £4.5k. */
export const short = (v: number) => {
  const a = Math.abs(v);
  return (v < 0 ? "−£" : "£") + (a >= 1e3 ? `${+(a / 1e3).toFixed(1)}k` : `${Math.round(a)}`);
};

const WHY: Record<string, string> = {
  recency_days: "Days since last order", orders: "Number of orders", spend: "Total spend", spend_90: "Recent spend",
  median_order: "Usual order size", products: "Variety bought", lateness: "Later than usual", tenure_days: "Time as a customer",
  cancel_share: "Cancellations", one_order: "Only one order", is_uk: "Based in the UK", is_wholesale: "Wholesale", q4_ahead: "Christmas ahead",
};
export const whyName = (f: string) => WHY[f] ?? f;
