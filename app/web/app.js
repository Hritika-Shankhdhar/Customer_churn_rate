const $ = (s, el = document) => el.querySelector(s);
const START = { budget: DATA.facts.budget, cost: 15, margin: 0.3, save: 0.25 };
const COLOUR = { A: "#4c8fd6", B: "#c2558f", C: "#e8792f" };
const NAME = { A: "Heuristic", B: "Churn-only", C: "Expected value" };
const HOW = { A: "Offer to whoever has been quiet the longest", B: "Offer to whoever the model says will leave", C: "Offer where the likely return beats the cost" };
const WHY = { recency_days: "Days since last order", orders: "Number of orders", spend: "Spend in 270 days", spend_90: "Spend in 90 days",
  median_order: "Typical order size", products: "Different products", lateness: "Late by their own rhythm", tenure_days: "Time since first order",
  cancel_share: "Share cancelled", one_order: "Only one order", is_uk: "UK or abroad", is_wholesale: "Wholesale buyer", q4_ahead: "Christmas ahead" };
const tenPercent = (d) => Math.floor(DATA.windows[d].id.length * DATA.facts.budget_share) * START.cost;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const dates = Object.keys(DATA.windows).sort().reverse();
const state = { ...START, window: dates[0], policy: "C", reveal: false, customer: null };
let W, orders, results;

const money = (v, d = 0) => { const r = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }); return (v < 0 && Number(r.replace(/,/g, "")) ? "−£" : "£") + r; };
const pct = (v, d = 0) => (v * 100).toFixed(d) + "%";
const date = (s) => new Date(s.slice(0, 10) + "T00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (n, w) => `${n.toLocaleString("en-GB")} ${w}${n === 1 ? "" : "s"}`;
const go = (id) => $("#" + id).scrollIntoView({ behavior: calm ? "auto" : "smooth" });

/* ---------- small helpers: counting numbers and one shared tooltip ---------- */
function countTo(el, value, text = money) {
  const from = el._v ?? 0, t0 = performance.now();
  el._v = value; cancelAnimationFrame(el._f);
  if (calm || document.hidden) { el.textContent = text(value); return; }
  const step = (t) => { const k = Math.min(1, (t - t0) / 450), e = 1 - (1 - k) ** 3; el.textContent = text(from + (value - from) * e); if (k < 1) el._f = requestAnimationFrame(step); };
  el.textContent = text(from); el._f = requestAnimationFrame(step);
}
const tip = $("#tip");
function showTip(e, html) {
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, e.clientX + 16)) + "px";
  tip.style.top = (e.clientY + r.height + 24 > innerHeight ? e.clientY - r.height - 14 : e.clientY + 16) + "px";
}
const hideTip = () => { tip.hidden = true; };
document.addEventListener("pointermove", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) showTip(e, t.dataset.tip); else if (e.target.id !== "dots" && !e.target.closest?.("#curve")) hideTip(); });
addEventListener("scroll", hideTip, { passive: true });

/* ---------- the customer map ---------- */
const canvas = $("#dots"), ctx = canvas.getContext("2d");
let dots = [], frame = 0, hover = -1, size = { w: 0, h: 0 };
const PAD = { l: 62, r: 18, t: 16, b: 46 }, BAND = 46;
const MAXLOG = Math.log10(60000), MINLOG = Math.log10(3);
let xMax = 1; // the axis ends just past the highest prediction in the window
const xOf = (p) => PAD.l + (p / xMax) * (size.w - PAD.l - PAD.r);
function yOf(spend, jitter = 0.5) {
  const floor = size.h - PAD.b;
  if (spend <= 0) return floor - 6 - jitter * (BAND - 16);
  const k = Math.max(0, Math.min(1, (Math.log10(Math.max(spend, 3)) - MINLOG) / (MAXLOG - MINLOG)));
  return floor - BAND - k * (floor - BAND - PAD.t);
}
const noise = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

function placeDots(first) {
  const old = dots;
  dots = W.id.map((id, i) => {
    const tx = xOf(W.p[i]), ty = yOf(W.spend90[i], noise(id)), o = old[i];
    return { tx, ty, x: o ? o.x : first && !calm ? size.w * noise(id + 1) : tx, y: o ? o.y : first && !calm ? size.h * noise(id + 2) : ty, on: 0, goal: 0, wait: 0 };
  });
  lightDots();
}
function lightDots() {
  if (!dots.length) return; // the map has not been measured yet
  dots.forEach((d) => { d.goal = 0; d.wait = 0; });
  if (state.policy) results[state.policy].picked.forEach((i, n, all) => { dots[i].goal = 1; dots[i].wait = calm ? 0 : (n / all.length) * 22; });
  wake();
}
function wake() { if (!frame) frame = requestAnimationFrame(draw); }
function draw() {
  frame = 0;
  let moving = false;
  const k = calm || document.hidden ? 1 : 0.13;
  for (const d of dots) {
    d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k;
    if (d.wait > 0) { d.wait--; moving = true; } else d.on += (d.goal - d.on) * (calm ? 1 : 0.2);
    if (Math.abs(d.tx - d.x) + Math.abs(d.ty - d.y) > 0.3 || Math.abs(d.goal - d.on) > 0.01) moving = true;
  }
  paint();
  if (moving) wake();
}
function paint() {
  const { w, h } = size, floor = h - PAD.b;
  ctx.clearRect(0, 0, w, h);
  // Region where an offer is worth its cost: spend > cost / (chance x save x margin)
  const edge = [];
  for (let p = 0.005; p <= xMax + 0.0001; p += 0.005) edge.push([xOf(p), yOf(state.cost / (p * state.save * state.margin))]);
  ctx.beginPath(); ctx.moveTo(edge[0][0], PAD.t);
  edge.forEach(([x, y]) => ctx.lineTo(x, Math.max(PAD.t, y)));
  ctx.lineTo(xOf(xMax), PAD.t); ctx.closePath(); ctx.fillStyle = "#e8792f17"; ctx.fill();
  ctx.beginPath(); edge.filter(([, y]) => y > PAD.t + 0.5).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = "#ffa66b"; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);

  ctx.font = '14px "Hanken Grotesk", sans-serif'; ctx.fillStyle = "#b9aa9d"; ctx.strokeStyle = "#2e2721"; ctx.lineWidth = 1;
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  [[0, "£0"], [10, "£10"], [100, "£100"], [1000, "£1,000"], [10000, "£10k"]].forEach(([v, t]) => { const y = yOf(v); ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); if (v) ctx.stroke(); ctx.fillText(t, PAD.l - 9, y); });
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  for (let p = 0; p <= xMax + 0.001; p += 0.2) ctx.fillText(pct(p), Math.min(xOf(p), w - 20), floor + 18);
  ctx.fillText("Chance of leaving →", (PAD.l + w) / 2, h - 8);

  const colour = COLOUR[state.policy] || "#fff";
  for (const pass of [0, 1]) dots.forEach((d, i) => {
    if ((d.on > 0.02) !== !!pass) return;
    const r = 2.1 + d.on * 2;
    if (!pass) { ctx.fillStyle = state.policy ? "#cdbcac42" : "#e6d6c68c"; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, 7); ctx.fill(); return; }
    ctx.globalAlpha = 0.25 + 0.7 * d.on; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, 7);
    if (state.reveal && !W.left[i]) { ctx.strokeStyle = colour; ctx.lineWidth = 1.3; ctx.stroke(); }
    else { ctx.fillStyle = colour; ctx.fill(); }
    ctx.globalAlpha = 1;
  });
  ctx.textAlign = "right"; ctx.fillStyle = "#ffc49b"; ctx.font = '600 15px "Hanken Grotesk", sans-serif';
  ctx.fillText("Worth an offer", w - PAD.r - 8, PAD.t + 20);
  for (const i of [state.customer, hover]) if (i != null && i >= 0 && dots[i]) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(dots[i].x, dots[i].y, 8, 0, 7); ctx.stroke(); }
}
function resizeMap() {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (!r.width) return;
  const first = !size.w;
  size = { w: r.width, h: r.height };
  canvas.width = r.width * dpr; canvas.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (first) placeDots(true); else { dots.forEach((d, i) => { d.tx = xOf(W.p[i]); d.ty = yOf(W.spend90[i], noise(W.id[i])); }); wake(); }
}
function nearest(e) {
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = -1, dist = 260;
  dots.forEach((d, i) => { const q = (d.x - x) ** 2 + (d.y - y) ** 2 - d.goal * 20; if (q < dist) { dist = q; best = i; } });
  return best;
}
canvas.addEventListener("pointermove", (e) => {
  const i = nearest(e); if (i !== hover) { hover = i; wake(); }
  if (i < 0) return hideTip();
  showTip(e, `<b>Customer ${W.id[i]}</b><br>${pct(W.p[i])} chance of leaving<br>${money(W.spend90[i])} spent in 90 days<br>Offer worth ${money(expectedValue(W.p[i], W.spend90[i], state), 2)}<br><span style="color:#d5c5b6">Click for details</span>`);
});
canvas.addEventListener("pointerleave", () => { hover = -1; hideTip(); wake(); });
canvas.addEventListener("click", (e) => { const i = nearest(e); if (i >= 0) { hideTip(); selectCustomer(i); go("customer"); } });

/* ---------- strategies and settings ---------- */
$("#policies").innerHTML = POLICY_KEYS.map((k) => `<button class="policy" role="radio" data-k="${k}" style="--k:${COLOUR[k]}">
  <span class="name"><i></i>${k}. ${NAME[k]}</span><span class="big"></span><small class="line"></small><small>${HOW[k]}</small></button>`).join("");
$("#policies").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setPolicy(b.dataset.k); });
$("#policies").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
  e.preventDefault(); const k = POLICY_KEYS[(POLICY_KEYS.indexOf(state.policy) + d + 3) % 3]; setPolicy(k); $(`[data-k=${k}]`).focus();
});
const SLIDERS = [["budget", "Budget", 300, 15000, 15, (v) => money(v), "What the shop can spend"], ["cost", "Cost of one offer", 1, 50, 1, (v) => money(v), ""],
  ["margin", "Profit margin", 0.05, 0.6, 0.01, (v) => pct(v), "Profit kept from each £1 sold"], ["save", "Save rate", 0.01, 0.6, 0.01, (v) => pct(v), "Leavers an offer wins back. A guess!"]];
$("#sliders").innerHTML = SLIDERS.map(([k, label, a, b, step, , help]) => `<label class="slider"><span>${label}<output id="o-${k}"></output></span><input type="range" id="s-${k}" min="${a}" max="${b}" step="${step}"><small>${help}</small></label>`).join("");
SLIDERS.forEach(([k]) => $("#s-" + k).addEventListener("input", (e) => { state[k] = +e.target.value; update(); }));
$("#window").innerHTML = dates.map((d, i) => `<option value="${d}">From ${date(d)}${i ? "" : " (final test)"}</option>`).join("");
$("#window").addEventListener("change", (e) => setWindow(e.target.value));
$("#reveal").addEventListener("change", (e) => { state.reveal = e.target.checked; caption(); wake(); });
const PRESET = { weak: { ...START, save: 0.08 }, tight: { ...START, budget: 1005 }, reset: { ...START } };
document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => { Object.assign(state, PRESET[b.dataset.preset]); if (b.dataset.preset === "reset") { setWindow(dates[0]); state.budget = START.budget; setPolicy("C"); } update(); }));
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));

function setPolicy(k) { state.policy = k; paintPolicies(); caption(); lightDots(); drawCurve(); }
function setWindow(d) {
  if (d === state.window && W) return;
  // The plan is always "10% of customers", so an untouched budget follows the window.
  if (!state.window || state.budget === tenPercent(state.window)) state.budget = tenPercent(d);
  state.window = d; W = DATA.windows[d]; xMax = Math.min(1, Math.ceil(Math.max(...W.p) * 20 + 0.4) / 20); state.customer = null; hover = -1; $("#window").value = d;
  compute(); if (size.w) placeDots(false);
  $("#ids").innerHTML = rankFor(W, "C", state).slice(0, 40).map((i) => `<option value="${W.id[i]}">`).join("");
  selectCustomer(orders.C[0] ?? 0); update();
}
function compute() {
  orders = {}; results = {};
  POLICY_KEYS.forEach((k) => { orders[k] = rankFor(W, k, state); results[k] = evaluatePolicy(W, k, state, orders[k]); });
}
function paintPolicies() {
  POLICY_KEYS.forEach((k) => {
    const b = $(`[data-k=${k}]`), r = results[k], on = state.policy === k;
    b.setAttribute("aria-checked", on); b.tabIndex = on || (!state.policy && k === "C") ? 0 : -1;
    const big = $(".big", b); countTo(big, r.net); big.classList.toggle("loses", r.net < -0.5);
    $(".line", b).textContent = r.picked.length ? `net profit from ${plural(r.picked.length, "offer")}, ROI ${r.roi < 0 ? "−" : "+"}${pct(Math.abs(r.roi))}` : "sends no offers at these settings";
  });
}
function caption() {
  const k = state.policy, el = $("#caption");
  $("#fieldtitle").textContent = "Recent spend (last 90 days) against chance of leaving";
  if (!k) { el.textContent = "Each dot is one customer. Further right means more likely to leave. Higher up means they spent more recently."; return; }
  const r = results[k], n = r.picked.length;
  if (!n) { el.textContent = "At these settings no customer is worth the cost, so this strategy keeps the money."; return; }
  if (state.reveal) { const left = r.picked.filter((i) => W.left[i]).length; el.textContent = `Solid dots really left: ${left} of ${n}. Hollow dots were staying anyway, so their offer earned nothing.`; return; }
  if (k === "C") el.textContent = `All ${n} offers go above the dashed line, where the likely return beats the ${money(state.cost)} cost. These customers have something to lose.`;
  else {
    const zero = r.picked.filter((i) => W.spend90[i] <= 0).length, below = r.picked.filter((i) => expectedValue(W.p[i], W.spend90[i], state) <= 0).length;
    el.textContent = k === "A" ? `${zero} of ${n} offers go to people who spent nothing in the last 90 days. There’s no recent spend left to save.`
      : `These customers are the most likely to go, but ${below} of ${n} spend too little for an offer to pay for itself.`;
  }
}
function update() {
  compute(); paintPolicies(); caption(); lightDots(); drawCurve();
  SLIDERS.forEach(([k, , a, b, , fmt]) => { const s = $("#s-" + k); s.value = state[k]; s.style.setProperty("--at", ((state[k] - a) / (b - a)) * 100 + "%"); $("#o-" + k).textContent = fmt(state[k]); });
  $("#lede").innerHTML = `A shop can afford <b>${plural(Math.floor(state.budget / state.cost), "win-back offer")}</b>. Each dot below is one of its ${W.id.length.toLocaleString("en-GB")} active customers. Pick a strategy and watch who gets an offer, and what it would have earned.`;
  if (state.customer != null) renderCustomer(false);
}

/* ---------- walkthrough ---------- */
const TOUR = [
  ["Meet the customers", () => "Every dot is a real customer. Dots on the right are likely to leave. Dots near the top spent a lot recently.", { policy: null }],
  ["The obvious idea fails", () => `Send offers to whoever has been away the longest. They sit at the bottom: no recent spend, nothing to save. Result: ${money(results.A.net)}.`, { policy: "A" }],
  ["Prediction alone isn’t enough", () => `Now ask the model who is most likely to leave. It finds real leavers, but most of them spend little. Result: ${money(results.B.net)}.`, { policy: "B" }],
  ["Count the money too", () => `Multiply the chance of leaving by the money at stake, then subtract the cost. Result: ${money(results.C.net)}.`, { policy: "C" }],
  ["The catch", () => `We assumed an offer wins back 25% of leavers. If it is really 8%, sending the planned ${Math.floor(START.budget / START.cost)} offers would lose ${money(Math.abs(plannedAt(0.08)))}. Knowing that in advance, only ${results.C.picked.length} offers are worth sending. So test on a small group first.`, { policy: "C", save: 0.08 }],
];
const plannedAt = (save) => evaluatePolicy(W, "C", START).picked.reduce((t, i) => t + realProfit(W, i, { ...START, save }), 0);
let step = -1;
function tour(n) {
  if (n >= TOUR.length || n < 0) { step = -1; $("#tour").hidden = true; Object.assign(state, START, { policy: "C" }); update(); return; }
  step = n; Object.assign(state, START, { save: START.save }, TOUR[n][2]); $("#tour").hidden = false; update();
  $("#tourTitle").textContent = `${n + 1} of ${TOUR.length}: ${TOUR[n][0]}`; $("#tourText").textContent = TOUR[n][1]();
  $("#tourBack").disabled = n === 0; $("#tourNext").textContent = n === TOUR.length - 1 ? "Finish" : "Next";
}
$("#tourStart").onclick = () => { setWindow(dates[0]); $("#reveal").checked = state.reveal = false; tour(0); $(".board").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" }); $("#tourNext").focus({ preventScroll: true }); };
$("#tourNext").onclick = () => tour(step + 1); $("#tourBack").onclick = () => tour(step - 1); $("#tourEnd").onclick = () => tour(-1);

/* ---------- one customer ---------- */
function selectCustomer(i) { state.customer = i; $("#cid").value = W.id[i]; $("#searchmsg").textContent = ""; renderCustomer(true); wake(); }
function renderCustomer(animate) {
  const i = state.customer, ev = expectedValue(W.p[i], W.spend90[i], state), chosen = results.C.picked.includes(i);
  const need = state.cost / Math.max(1e-9, W.p[i] * state.save * state.margin);
  const reason = chosen ? "The likely return beats the cost." : ev > 0 ? "Worth it, but the budget runs out on better customers first." : `They would need to spend about ${money(need)} to be worth an offer.`;
  const why = Object.keys(WHY).map((k, j) => [WHY[k], W.why[j][i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6), top = Math.abs(why[0][1]) || 1;
  const cell = (v, label) => `<div><b>${v}</b><small>${label}</small></div>`;
  $("#card").innerHTML = `<article class="person ${chosen ? "yes" : "no"}"><div>
    <div class="verdict"><span class="big">${chosen ? "Target" : "Skip"}</span><span>${reason}</span></div>
    <div class="sum">${cell(pct(W.p[i], 1), "chance of leaving")}<i>×</i>${cell(pct(state.save), "save rate")}<i>×</i>${cell(pct(state.margin), "margin")}<i>×</i>${cell(money(W.spend90[i]), "90-day spend")}<i>−</i>${cell(money(state.cost), "cost")}<i>=</i>${cell(money(ev, 2), "expected value")}</div>
    <p class="facts">${W.wholesale[i] ? "Wholesale" : "Retail"} customer, ${W.uk[i] ? "UK" : "outside the UK"}. ${plural(W.orders[i], "order")} in 270 days, the last one ${Math.round(W.recency[i])} days before the cutoff. What really happened next: <b>${W.left[i] ? "they left" : "they came back"}</b>.</p></div>
    <div class="why"><h3>Why this score?</h3><p class="sub">Blue pushes towards staying, orange towards leaving.</p>
    ${why.map(([n, v]) => `<div class="whyrow"><span>${n}</span><div class="whybar" role="img" aria-label="${v > 0 ? "towards leaving" : "towards staying"}"><i style="${v > 0 ? "left" : "right"}:50%;width:${(Math.abs(v) / top) * 49}%;background:${v > 0 ? COLOUR.C : COLOUR.A};${animate ? "" : "animation:none"}"></i></div></div>`).join("")}</div></article>`;
}
$("#search").addEventListener("submit", (e) => { e.preventDefault(); const i = W.id.indexOf(+$("#cid").value); if (i < 0) $("#searchmsg").textContent = "No active customer has that ID in this window. Try Surprise me."; else selectCustomer(i); });
$("#surprise").onclick = () => { const pool = Math.random() < 0.5 && results.C.picked.length ? results.C.picked : W.id.map((_, i) => i); selectCustomer(pool[Math.floor(Math.random() * pool.length)]); };

/* ---------- the game: final test window, standard settings ---------- */
let game;
function newGame() {
  const w = DATA.windows[dates[0]], picked = evaluatePolicy(w, "C", START).picked, set = new Set(picked), rest = w.id.map((_, i) => i).filter((i) => !set.has(i) && w.spend90[i] > 20);
  const take = (a, n) => { const c = [...a]; return Array.from({ length: n }, () => c.splice(Math.floor(Math.random() * c.length), 1)[0]); };
  game = { w, set, deck: take([...take(picked, 3), ...take(rest, 3)], 6), n: 0, you: 0, model: 0 }; dealCard();
}
function dealCard() {
  const { w, deck, n } = game, i = deck[n], c = (v, l) => `<div><small>${l}</small><span class="big">${v}</span></div>`;
  $("#game").innerHTML = `<div class="deal"><p class="sub" style="margin:0 0 1rem">Customer ${n + 1} of ${deck.length}</p><div class="clues">${c(money(w.spend90[i]), "Spent in 90 days")}${c(w.orders[i], "Orders in 270 days")}${c(Math.round(w.recency[i]), "Days since last order")}${c(w.wholesale[i] ? "Shop" : "Person", "Type of buyer")}</div></div>
    <div class="gamebtns"><button class="primary" data-a="1">Send the offer</button><button data-a="0">Skip</button></div>`;
}
$("#game").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.again) return newGame();
  if (b.dataset.next) { game.n++; return game.n < game.deck.length ? (dealCard(), $("#game button").focus({ preventScroll: true })) : endGame(); }
  const { w, deck, n, set } = game, i = deck[n], profit = realProfit(w, i, START), sent = b.dataset.a === "1", modelSent = set.has(i);
  if (sent) game.you += profit; if (modelSent) game.model += profit;
  const said = w.left[i] ? "They really were leaving" : "They were staying anyway";
  $(".gamebtns").innerHTML = `<p class="result" role="status">${said}. An offer was worth <b>${money(profit, 2)}</b>. You ${sent ? "sent it" : "skipped"}; the model gave them ${pct(w.p[i])} and ${modelSent ? "sent it" : "skipped"}.</p><button class="primary" data-next="1">${n + 1 < deck.length ? "Next customer" : "See the score"}</button>`;
  $("#game button").focus({ preventScroll: true });
});
function endGame() {
  const d = game.you - game.model, text = Math.abs(d) < 0.005 ? "A draw." : d > 0 ? "You won this round. With only six customers luck matters a lot. The model’s edge shows over hundreds." : "The model won this round. It weighs the chance of leaving against the money every time.";
  $("#game").innerHTML = `<div class="score deal"><div><small class="sub">You</small><div class="big">${money(game.you, 2)}</div></div><div><small class="sub">Model</small><div class="big">${money(game.model, 2)}</div></div><p class="result">${text}</p></div><div class="gamebtns"><button class="primary" data-again="1">Play again</button></div>`;
  $("#game button").focus({ preventScroll: true });
}

/* ---------- charts ---------- */
function plot(id, pad) { const el = $(id), w = el.clientWidth, h = el.clientHeight; return { el, w, h, l: pad[3], t: pad[0], r: w - pad[1], b: h - pad[2] }; }
const svg = (p, body) => { p.el.innerHTML = `<svg viewBox="0 0 ${p.w} ${p.h}" role="img">${body}</svg>`; };
function ticks(lo, hi, n = 5) { const raw = (hi - lo) / n || 1, m = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].find((k) => k * m >= raw) * m, out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(v); return out; }
const short = (v) => (Math.abs(v) >= 1000 ? money(v / 1000, Math.abs(v) % 1000 ? 1 : 0) + "k" : money(v));

function drawCurve() {
  const p = plot("#curve", [14, 14, 46, 58]); if (!p.w) return;
  const top = 15000, cum = {};
  POLICY_KEYS.forEach((k) => { let t = 0; cum[k] = [0, ...orders[k].map((i) => (t += realProfit(W, i, state)))]; });
  const at = (k, b) => cum[k][Math.min(cum[k].length - 1, Math.floor(b / state.cost))];
  const xs = Array.from({ length: 121 }, (_, i) => (i / 120) * top), all = POLICY_KEYS.flatMap((k) => xs.map((b) => at(k, b)));
  const lo = Math.min(...all), hi = Math.max(...all, 100), gap = (hi - lo) * 0.06, X = (b) => p.l + (b / top) * (p.r - p.l), Y = (v) => p.b - ((v - lo + gap) / (hi - lo + 2 * gap)) * (p.b - p.t);
  const dash = { A: "2 5", B: "8 5", C: "" };
  svg(p, ticks(lo, hi).map((v) => `<line class="${v === 0 ? "zero" : "grid"}" x1="${p.l}" x2="${p.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${p.l - 9}" y="${Y(v) + 5}" text-anchor="end">${short(v)}</text>`).join("")
    + [0, 5000, 10000, 15000].map((v) => `<text x="${X(v)}" y="${p.b + 20}" text-anchor="${v === top ? "end" : "middle"}">${short(v)}</text>`).join("")
    + `<text x="${(p.l + p.r) / 2}" y="${p.h - 3}" text-anchor="middle">Budget</text>`
    + POLICY_KEYS.map((k) => `<path d="M${xs.map((b) => X(b).toFixed(1) + " " + Y(at(k, b)).toFixed(1)).join("L")}" fill="none" stroke="${COLOUR[k]}" stroke-width="${k === state.policy ? 3.5 : 2}" stroke-dasharray="${dash[k]}" stroke-linejoin="round"/>`).join("")
    + `<line x1="${X(state.budget)}" x2="${X(state.budget)}" y1="${p.t}" y2="${p.b}" stroke="#f5eee7" stroke-width="1.5"/>` + POLICY_KEYS.map((k) => `<circle cx="${X(state.budget)}" cy="${Y(at(k, state.budget))}" r="5.5" fill="${COLOUR[k]}" stroke="#1b1714" stroke-width="2"/>`).join("")
    + `<line id="cross" y1="${p.t}" y2="${p.b}" stroke="#b9aa9d" stroke-dasharray="3 4" visibility="hidden"/>`);
  let legend = $("#curveKey"); if (!legend) { legend = document.createElement("p"); legend.id = "curveKey"; legend.className = "sub"; p.el.after(legend); legend.innerHTML = keyHtml(POLICY_KEYS.map((k) => [NAME[k], COLOUR[k], dash[k]])); }
  const budgetAt = (e) => { const r = p.el.getBoundingClientRect(); return Math.max(300, Math.min(top, Math.round((((e.clientX - r.left - p.l) / (p.r - p.l)) * top) / 15) * 15)); };
  p.el.onpointermove = (e) => { const b = budgetAt(e), c = $("#cross"); c.setAttribute("x1", X(b)); c.setAttribute("x2", X(b)); c.setAttribute("visibility", "visible"); showTip(e, `<b>${money(b)} budget</b><br>` + POLICY_KEYS.map((k) => `${NAME[k]}: ${money(at(k, b))}`).join("<br>")); };
  p.el.onpointerleave = () => { $("#cross").setAttribute("visibility", "hidden"); hideTip(); };
  p.el.onclick = (e) => { state.budget = budgetAt(e); update(); };
  p.el.style.cursor = "pointer";
}
const keyHtml = (items) => items.map(([n, c, d = ""]) => `<span style="margin-right:1.4rem;white-space:nowrap"><svg width="26" height="10" style="margin-right:.45rem"><line x1="0" x2="26" y1="5" y2="5" stroke="${c}" stroke-width="3" stroke-dasharray="${d}"/></svg>${n}</span>`).join("");

function drawWindows() {
  const p = plot("#windowsChart", [26, 6, 34, 54]), rows = [...dates].reverse(), val = (d, k) => DATA.results.policies.find((r) => r.test_from.slice(0, 10) === d && r.policy === k);
  const lo = -6500, hi = 19000, Y = (v) => p.b - ((v - lo) / (hi - lo)) * (p.b - p.t), slot = (p.r - p.l) / rows.length, bw = Math.min(54, slot / 4.2), small = p.w < 600;
  svg(p, [-5000, 0, 5000, 10000, 15000].map((v) => `<line class="${v ? "grid" : "zero"}" x1="${p.l}" x2="${p.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${p.l - 9}" y="${Y(v) + 5}" text-anchor="end">${short(v)}</text>`).join("")
    + rows.map((d, n) => { const mid = p.l + slot * (n + 0.5); return `<g class="pick" data-d="${d}" tabindex="0" role="button" aria-label="Load the window from ${date(d)}"><rect class="hit" x="${mid - slot / 2 + 3}" y="${p.t - 18}" width="${slot - 6}" height="${p.b - p.t + 48}" rx="8"/>`
      + POLICY_KEYS.map((k, j) => { const r = val(d, k), x = mid + (j - 1.5) * (bw + 3), y = Math.min(Y(0), Y(r.net_profit)), h = Math.abs(Y(r.net_profit) - Y(0));
        return `<rect class="bar" x="${x}" y="${y}" width="${bw}" height="${h}" rx="4" fill="${COLOUR[k]}" data-tip="<b>${NAME[k]}</b><br>${plural(r.targeted, "offer")}<br>Net profit ${money(r.net_profit)}<br>${pct(r.really_leaving)} were really leaving"/>` + (small && k !== "C" ? "" : `<text class="strong" x="${x + bw / 2}" y="${r.net_profit < 0 ? y + h + 16 : y - 7}" text-anchor="middle" style="font-size:13px">${small ? short(Math.round(r.net_profit / 100) * 100) : money(r.net_profit)}</text>`); }).join("")
      + `<text x="${mid}" y="${p.h - 6}" text-anchor="middle">${small ? date(d).slice(0, -5) : "From " + date(d)}</text></g>`; }).join(""));
  if (!p.el.nextElementSibling.classList.contains("sub")) p.el.insertAdjacentHTML("afterend", `<p class="sub">${keyHtml(POLICY_KEYS.map((k) => [NAME[k], COLOUR[k]]))}</p>`);
  p.el.querySelectorAll(".pick").forEach((g) => { const f = () => { setWindow(g.dataset.d); go("stage"); }; g.onclick = f; g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); f(); } }; });
}
function drawReliability() {
  const p = plot("#reliability", [12, 12, 46, 48]), X = (v) => p.l + v * (p.r - p.l), Y = (v) => p.b - v * (p.b - p.t), line = (m, c, d, n) => { const r = DATA.results.reliability.filter((q) => q.method === m);
    return `<path d="M${r.map((q) => X(q.predicted) + " " + Y(q.actual)).join("L")}" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="${d}"/>` + r.map((q) => `<circle cx="${X(q.predicted)}" cy="${Y(q.actual)}" r="6" fill="${c}" stroke="#1b1714" stroke-width="2" data-tip="<b>${n}</b><br>Said ${pct(q.predicted)}, really ${pct(q.actual)}<br>${q.n} customers"/>`).join(""); };
  svg(p, [0, 0.25, 0.5, 0.75, 1].map((v) => `<line class="grid" x1="${p.l}" x2="${p.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${p.l - 8}" y="${Y(v) + 5}" text-anchor="end">${pct(v)}</text><text x="${X(v)}" y="${p.b + 20}" text-anchor="${v === 1 ? "end" : "middle"}">${pct(v)}</text>`).join("")
    + `<text x="${(p.l + p.r) / 2}" y="${p.h - 3}" text-anchor="middle">What it predicted (up: what happened)</text><line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="#b9aa9d" stroke-dasharray="4 5"/>` + line("rule", COLOUR.A, "6 4", "Simple rule") + line("model", COLOUR.C, "", "Model"));
  if (!p.el.nextElementSibling) p.el.insertAdjacentHTML("afterend", `<p class="sub">${keyHtml([["Model", COLOUR.C], ["Simple rule", COLOUR.A, "6 4"]])}</p>`);
}
function drawMonthly() {
  const p = plot("#monthly", [10, 4, 30, 54]), m = DATA.results.monthly_revenue, hi = Math.max(...m.map((r) => r.net)) * 1.05, Y = (v) => p.b - (v / hi) * (p.b - p.t), s = (p.r - p.l) / m.length, mon = (t) => new Date(t + "-01T00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  svg(p, ticks(0, hi, 4).map((v) => `<line class="grid" x1="${p.l}" x2="${p.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${p.l - 9}" y="${Y(v) + 5}" text-anchor="end">${v >= 1e6 ? "£" + v / 1e6 + "m" : short(v)}</text>`).join("")
    + m.map((r, i) => `<rect class="bar" x="${p.l + i * s + 1}" y="${Y(r.net)}" width="${s - 3}" height="${p.b - Y(r.net)}" rx="3" fill="${+r.month.slice(5) >= 10 ? COLOUR.C : "#6d6055"}" data-tip="<b>${mon(r.month)}</b><br>${money(r.net)}"/>` + (r.month.endsWith("-01") || r.month.endsWith("-07") ? `<text x="${p.l + (i + 0.5) * s}" y="${p.h - 6}" text-anchor="middle">${mon(r.month)}</text>` : "")).join(""));
}
const table = (head, rows) => `<table><thead><tr>${head.map((h, i) => `<th class="${i ? "n" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
const tr = (cells, cls = "", win = -1) => `<tr class="${cls}">${cells.map((c, i) => `<td class="${i ? "n" : ""}${i === win ? " win" : ""}">${c}</td>`).join("")}</tr>`;
function staticParts() {
  const R = DATA.results, F = DATA.facts, C = F.concentration, boot = R.bootstrap.find((r) => r.quantity === "C");
  $("#simple").innerHTML = table(["Extra check: simpler ways to use the money formula", "Expected value (model)", "Same formula, simple rule", "Just the top spenders"], [...dates].reverse().map((d) => tr([`From ${date(d)}`, ...["C", "rule_value", "top_spenders"].map((k) => money(R.policies.find((r) => r.test_from.slice(0, 10) === d && r.policy === k).net_profit))], "", 1)));
  $("#scores").innerHTML = table(["Window from", "Left", "Method", "ROC-AUC", "PR-AUC", "Brier"], R.metrics.map((r) => { const m = r.method !== "Recency rule"; return tr([m ? "" : date(r.test_from), m ? "" : pct(r.churn_rate), m ? "Model" : "Rule", ...[r.roc_auc, r.pr_auc, r.brier].map((v) => (m ? `<b>${v.toFixed(3)}</b>` : v.toFixed(3)))]); }));
  $("#risks").innerHTML = `<div><b>${pct(C.break_even_save_rate)} or more</b><p>of leavers must be won back, or the campaign loses money. The plan assumes 25%, and nobody has tested it. Try it on a small random group first.</p></div>
    <div><b>${money(boot.low)} to ${money(boot.high)}</b><p>is the 95% range around the ${money(C.net_profit)} result after redrawing the customers 2,000 times. It doesn’t cover doubt about the save rate.</p></div>
    <div><b>${C.offers_that_paid} of ${C.offers}</b><p>offers paid off. The top five customers alone bring ${pct(C.top_5 / C.net_profit)} of the profit.</p></div>`;
  const ms = [...new Set(R.break_even.map((r) => r.margin))], ss = [...new Set(R.break_even.map((r) => r.save_rate))].reverse(), mix = (v) => { const k = Math.min(1, Math.sqrt(Math.abs(v) / (v < 0 ? 3405 : 16200))), a = [44, 38, 33], b = v < 0 ? [62, 118, 178] : [232, 121, 47]; return [`rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`, v > 0 && k > 0.8 ? "#1a0e05" : "#fff"]; };
  $("#heat").innerHTML = `<thead><tr><th scope="col">Save rate ↓ Margin →</th>${ms.map((m) => `<th scope="col">${pct(m)}</th>`).join("")}</tr></thead><tbody>${ss.map((s) => `<tr><th scope="row">${pct(s)}</th>${ms.map((m) => { const v = R.break_even.find((r) => r.margin === m && r.save_rate === s).net_profit, [bg, fg] = mix(v), plan = m === 0.3 && s === 0.25; return `<td class="${plan ? "plan" : ""}" style="background:${bg};color:${fg}" data-tip="${plan ? "<b>The plan</b><br>" : ""}Save rate ${pct(s)}, margin ${pct(m)}<br>Net profit ${money(v)}">${money(v)}</td>`; }).join("")}</tr>`).join("")}</tbody>`;
  $("#slices").innerHTML = table(["Group", "Customers", "Really left", "ROC-AUC", "Profit"], R.slices.map((r) => tr([r.slice, r.customers.toLocaleString("en-GB"), pct(r.churn_rate), r.roc_auc.toFixed(3), money(r.profit_C)])));
  $("#datasub").textContent = `${F.raw_rows.toLocaleString("en-GB")} raw rows became ${F.clean_rows.toLocaleString("en-GB")} clean rows for ${F.customers.toLocaleString("en-GB")} customers. Every removed row has one reason, and both columns add up exactly.`;
  const num = (v) => (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-GB");
  $("#clean").innerHTML = table(["Step", "Rows", "Revenue"], R.data_quality.map((r, i, a) => tr([r.step, num(r.rows), money(r.revenue, 2)], i === 0 || i === a.length - 1 ? "total" : "")));
  const sum = (k) => R.leakage_check.reduce((t, r) => t + r[k], 0);
  $("#leak").innerHTML = `<b>No peeking at the future.</b> For each cutoff date, everything after it was deleted and every clue was rebuilt from scratch. Of ${sum("values_compared").toLocaleString("en-GB")} values, ${sum("values_changed")} changed.`;
}

/* ---------- start ---------- */
state.window = null; setWindow(dates[0]); staticParts(); newGame();
let width = 0;
new ResizeObserver(() => { if (innerWidth === width) return; width = innerWidth; resizeMap(); drawCurve(); drawWindows(); drawReliability(); drawMonthly(); }).observe(document.body);
