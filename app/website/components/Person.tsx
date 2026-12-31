"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { pounds, whyName, type Data } from "@/lib/data";
import { DEAL, evaluatePolicy, expectedValue } from "@/lib/policy";
import Glass from "./Glass";
import Ticker from "./Ticker";

const pct = (v: number) => `${Math.round(v)}%`;

export default function Person({ data }: { data: Data }) {
  const w = data.windows[3], n = w.id.length;
  const byRisk = useMemo(() => w.p.map((_, i) => i).sort((a, b) => w.p[a] - w.p[b]), [w]);
  const picked = useMemo(() => new Set(evaluatePolicy(w, "C", { ...DEAL, budget: w.budget }).picked), [w]);
  const [at, setAt] = useState(() => byRisk.findLastIndex((j) => picked.has(j))), [miss, setMiss] = useState(false);
  const roll = useRef<gsap.core.Tween | null>(null), i = byRisk[at];
  const why = data.features.map((f, k) => ({ f, v: w.why[k][i] })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5);
  const top = Math.max(0.6, ...why.map((x) => Math.abs(x.v)));

  const go = (to: number) => {
    roll.current?.kill();
    const o = { v: at };
    roll.current = gsap.to(o, { v: to, duration: 1.1, ease: "power3.inOut", onUpdate: () => setAt(Math.round(o.v)) });
  };
  useEffect(() => () => { roll.current?.kill(); }, []);
  const find = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const k = byRisk.findIndex((j) => w.id[j] === Number(new FormData(e.currentTarget).get("id")));
    setMiss(k < 0); if (k >= 0) go(k);
  };

  return (
    <section className="person" id="person" data-nav="person">
      <div className="who-tools">
        <button onClick={() => go(Math.floor(Math.random() * n))}>Surprise me</button>
        <form onSubmit={find}><input name="id" inputMode="numeric" placeholder="Customer number" aria-label="Customer number" aria-invalid={miss} onChange={() => setMiss(false)} /><button>Find</button></form>
        {miss && <p role="alert">No one with that number in this test. Try 12748.</p>}
      </div>
      <h2 className="risk" style={{ "--p": w.p[i] } as React.CSSProperties}><span className="sr">Chance of leaving: </span><Ticker value={w.p[i] * 100} format={pct} duration={0.25} /></h2>
      <div className="who">
        <p className="who-id">Customer {w.id[i]}</p>
        <p>{pounds(w.spend90[i])} in 90 days</p>
        <p>{pounds(expectedValue(w.p[i], w.spend90[i], DEAL))} expected value</p>
        <p className={`verdict ${picked.has(i) ? "yes" : ""}`}>{picked.has(i) ? "Target" : "Skip"}</p>
      </div>
      <div className="why">
        <span className="why-head"><i>← keeps them</i><i>pushes them out →</i></span>
        {why.map((x, k) => (
          <div key={k}><span>{whyName(x.f)}</span><em><i style={{ width: `${(Math.abs(x.v) / top) * 50}%`, transform: `translateX(${x.v < 0 ? "-100%" : "0"})` }} className={x.v < 0 ? "in" : ""} /></em></div>
        ))}
      </div>
      <Glass className="dial" bend={80}>
        <input type="range" aria-label="Browse customers from safest to riskiest" aria-valuetext={`Customer ${w.id[i]}, ${pct(w.p[i] * 100)} chance of leaving`} min={0} max={n - 1} value={at}
          onChange={(e) => { roll.current?.kill(); setAt(+e.target.value); }} />
      </Glass>
    </section>
  );
}
