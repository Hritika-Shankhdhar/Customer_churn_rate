// The same three policies as src/policy.py. tests/test_site.py checks that both give identical answers.
const POLICY_KEYS = ["A", "B", "C"];

function expectedValue(p, spend, s) {
  return p * s.save * s.margin * spend - s.cost;
}

// Customers in the order a policy would pick them. C stops at the last one worth the cost.
function rankFor(w, key, s) {
  const score = key === "A" ? w.recency : key === "B" ? w.p : w.p.map((p, i) => expectedValue(p, w.spend90[i], s));
  let order = w.id.map((_, i) => i).sort((a, b) => score[b] - score[a] || w.id[a] - w.id[b]);
  if (key === "C") order = order.filter((i) => score[i] > 0);
  return order;
}

// An offer always costs money. It only earns if the customer really was leaving.
function realProfit(w, i, s) {
  return w.left[i] * s.save * s.margin * w.spend90[i] - s.cost;
}

function evaluatePolicy(w, key, s, order = rankFor(w, key, s)) {
  const picked = order.slice(0, Math.floor(s.budget / s.cost));
  const net = picked.reduce((t, i) => t + realProfit(w, i, s), 0);
  const spent = picked.length * s.cost;
  return { picked, net, spent, roi: spent ? net / spent : 0, leaving: picked.length ? picked.reduce((t, i) => t + w.left[i], 0) / picked.length : 0 };
}

if (typeof module !== "undefined") module.exports = { rankFor, evaluatePolicy, expectedValue };
