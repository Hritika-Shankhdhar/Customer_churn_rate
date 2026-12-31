// The same three policies as src/policy.py. tests/test_site.py checks that both give identical answers.
export type Key = "A" | "B" | "C";
export type Deal = { budget: number; cost: number; margin: number; save: number };
export type Win = {
  date: string; budget: number;
  id: number[]; p: number[]; spend90: number[]; recency: number[]; left: number[]; orders: number[]; why: number[][];
};

export const KEYS: Key[] = ["A", "B", "C"];
export const DEAL = { cost: 15, margin: 0.3, save: 0.25 };

export function expectedValue(p: number, spend: number, d: Omit<Deal, "budget">) {
  return p * d.save * d.margin * spend - d.cost;
}

/** Customers in the order a policy would pick them. C stops at the last one worth the cost. */
export function rankFor(w: Win, key: Key, d: Omit<Deal, "budget">) {
  const score = key === "A" ? w.recency : key === "B" ? w.p : w.p.map((p, i) => expectedValue(p, w.spend90[i], d));
  const order = w.id.map((_, i) => i).sort((a, b) => score[b] - score[a] || w.id[a] - w.id[b]);
  return key === "C" ? order.filter((i) => score[i] > 0) : order;
}

/** An offer always costs money. It only earns if the customer really was leaving. */
export function realProfit(w: Win, i: number, d: Omit<Deal, "budget">) {
  return w.left[i] * d.save * d.margin * w.spend90[i] - d.cost;
}

export function evaluatePolicy(w: Win, key: Key, d: Deal, order = rankFor(w, key, d), slots = Math.floor(d.budget / d.cost)) {
  const picked = order.slice(0, slots);
  const net = picked.reduce((t, i) => t + realProfit(w, i, d), 0);
  const paid = picked.filter((i) => realProfit(w, i, d) > 0);
  const spent = picked.length * d.cost;
  return { picked, net, paid, roi: spent ? net / spent : 0 };       // ROI = profit for each pound spent
}

/** Running profit after 0, 1, 2 ... offers, sampled at `points` even steps up to `max` offers. */
export function profitCurve(w: Win, key: Key, d: Omit<Deal, "budget">, max: number, points: number) {
  const order = rankFor(w, key, d), run = [0];
  for (const i of order.slice(0, max)) run.push(run[run.length - 1] + realProfit(w, i, d));
  return Array.from({ length: points }, (_, k) => run[Math.min(run.length - 1, Math.round((k / (points - 1)) * max))]);
}

/** The save rate at which this exact list of customers stops losing money. */
export function breakEven(w: Win, picked: number[], d: Omit<Deal, "budget">) {
  const atStake = picked.reduce((t, i) => t + w.left[i] * w.spend90[i], 0) * d.margin;
  return atStake > 0 ? (picked.length * d.cost) / atStake : Infinity;
}
