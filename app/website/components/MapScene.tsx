"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { LIGHT, POLICY_NAME, pounds, short, type Data } from "@/lib/data";
import { DEAL, evaluatePolicy, KEYS, type Key } from "@/lib/policy";
import { moneyY, type Stage } from "@/lib/stage";
import Glass from "./Glass";
import Ticker from "./Ticker";

export default function MapScene({ data, stage }: { data: Data; stage: Stage | null }) {
  const root = useRef<HTMLElement>(null), plot = useRef<HTMLDivElement>(null), lens = useRef<HTMLDivElement>(null);
  const [key, setKey] = useState<Key>("C"), [reveal, setReveal] = useState(false), [near, setNear] = useState(-1);
  const w = data.windows[3];
  const all = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, evaluatePolicy(w, k, { ...DEAL, budget: w.budget })])) as Record<Key, ReturnType<typeof evaluatePolicy>>, [w]);
  const now = all[key];

  useEffect(() => { if (stage) { stage.policy = key; stage.picks = new Set(all[key].picked); stage.paid = new Set(all[key].paid); stage.reveal = reveal; } }, [stage, key, reveal, all]);

  useGSAP(() => {
    if (stage) {
      gsap.fromTo(stage, { map: 0 }, { map: 1, ease: "none", immediateRender: false, scrollTrigger: { trigger: root.current, start: "top bottom", end: "top top", scrub: true } });
      gsap.fromTo(stage, { away: 0 }, { away: 1, ease: "none", immediateRender: false, scrollTrigger: { trigger: root.current, start: "bottom bottom", end: "bottom 25%", scrub: true } });
    }
    gsap.from(".map-ui", { autoAlpha: 0, y: 40, stagger: 0.08, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: root.current, start: "top 25%", toggleActions: "play none none reverse" } });
  }, { scope: root, dependencies: [stage], revertOnUpdate: true });

  // the glass lens glides after the pointer and names the closest customer
  useEffect(() => {
    const box = plot.current!, el = lens.current!;
    const px = gsap.quickTo(el, "x", { duration: 0.45, ease: "power3" }), py = gsap.quickTo(el, "y", { duration: 0.45, ease: "power3" });
    const move = (e: PointerEvent) => {
      if (!stage) return;
      const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
      let best = -1, dist = 40;
      for (let i = 0; i < w.id.length; i++) {
        const d = Math.hypot((stage.mapXY[i * 2] - x) * r.width, (stage.mapXY[i * 2 + 1] - y) * r.height) - (stage.picks.has(i) ? 5 : 0);
        if (d < dist) { dist = d; best = i; }
      }
      setNear(best); px(e.clientX - r.left); py(e.clientY - r.top);
    };
    const leave = () => setNear(-1);
    box.addEventListener("pointermove", move); box.addEventListener("pointerdown", move); box.addEventListener("pointerleave", leave);
    return () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerdown", move); box.removeEventListener("pointerleave", leave); };
  }, [stage, w]);

  // above this line, an offer is expected to pay for itself
  const line = Array.from({ length: 60 }, (_, i) => {
    const p = 0.02 + (i / 59) * 0.98;
    return `${(p * 100).toFixed(2)},${((1 - moneyY(DEAL.cost / (p * DEAL.save * DEAL.margin))) * 100).toFixed(2)}`;
  }).join(" ");

  return (
    <section ref={root} className="map" id="map" data-nav="map">
      <div className="pin">
        <div className="map-head map-ui">
          <h2 style={{ color: LIGHT[key] }}><Ticker value={now.net} format={pounds} /></h2>
          <p>{reveal ? `${now.paid.length} of ${now.picked.length} offers paid off` : `${now.picked.length} offers, ${pounds(w.budget)} spent`}</p>
        </div>
        <div className="plot" ref={plot} data-stage="map" role="img"
          aria-label={`Map of ${w.id.length} customers by risk of leaving and recent spend. ${POLICY_NAME[key]} picks ${now.picked.length} and would have made ${pounds(now.net)}.`}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={`pay-line ${key === "C" ? "on" : ""}`} aria-hidden>
            <polyline points={line} pathLength={1} />
          </svg>
          {[0, 100, 1000, 10000].map((v) => <i key={v} className="tick-y map-ui" style={{ bottom: `${moneyY(v) * 100}%` }}>{short(v)}</i>)}
          <span className="axis-x map-ui"><i>Staying</i><i>Leaving →</i></span>
          <div ref={lens} className={`lens ${near >= 0 ? "on" : ""}`}>
            <Glass bend={46} bulge={0.55} blur={0} />
            {near >= 0 && <p><b>{Math.round(w.p[near] * 100)}%</b> {pounds(w.spend90[near])}</p>}
          </div>
        </div>
        <Glass className="dock map-ui" bend={90}>
          <div role="radiogroup" aria-label="Who gets the offer?">
            {KEYS.map((k) => (
              <button key={k} role="radio" aria-checked={key === k} onClick={() => setKey(k)} style={{ "--c": LIGHT[k] } as React.CSSProperties}><i />{POLICY_NAME[k]}</button>
            ))}
          </div>
          <button className="reveal" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>{reveal ? "Hide result" : "Who paid off?"}</button>
        </Glass>
      </div>
    </section>
  );
}
