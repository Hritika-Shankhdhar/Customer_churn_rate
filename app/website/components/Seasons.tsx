"use client";
import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { LIGHT, POLICY_NAME, pounds, SEASON, short, type Data } from "@/lib/data";
import { DEAL, evaluatePolicy, KEYS } from "@/lib/policy";
import Stretch from "./Stretch";

export default function Seasons({ data }: { data: Data }) {
  const root = useRef<HTMLElement>(null), [hot, setHot] = useState<string>("C");
  const nets = useMemo(() => data.windows.map((w) => KEYS.map((k) => evaluatePolicy(w, k, { ...DEAL, budget: w.budget }).net)), [data]);
  const hi = Math.max(...nets.flat()), lo = Math.min(...nets.flat()), zero = (hi / (hi - lo)) * 100;

  useGSAP(() => {
    gsap.utils.toArray<HTMLElement>(".bar i").forEach((b, i) => {
      gsap.fromTo(b, { scaleY: 0 }, { scaleY: 1, ease: "power2.out", scrollTrigger: { trigger: ".bars", start: `top ${88 - (i % 12) * 2.5}%`, end: `top ${46 - (i % 12) * 2.5}%`, scrub: 0.4 } });
    });
    gsap.from(".seasons .stretch span", { xPercent: (i) => (i ? 40 : -25), ease: "none", scrollTrigger: { trigger: root.current, start: "top bottom", end: "top 15%", scrub: true } });
  }, { scope: root });

  return (
    <section ref={root} className="seasons" id="seasons" data-nav="seasons">
      <Stretch lines={["Four tests.", "Four wins."]} />
      <div className="bars" style={{ "--zero": `${zero}%` } as React.CSSProperties}>
        {nets.map((row, s) => (
          <div className="season" key={s}>
            {row.map((v, j) => {
              const k = KEYS[j], h = (Math.abs(v) / (hi - lo)) * 100;
              return (
                <button key={k} className={`bar ${v < 0 ? "down" : ""} ${hot === k ? "hot" : ""}`} onPointerEnter={() => setHot(k)} onFocus={() => setHot(k)} onClick={() => setHot(k)}
                  aria-label={`${SEASON[s]}, ${POLICY_NAME[k]}: ${pounds(v)}`}>
                  <i style={{ background: LIGHT[k], height: `${h}%`, top: v < 0 ? "var(--zero)" : `calc(var(--zero) - ${h}%)` }} />
                  <b style={{ top: v < 0 ? `calc(var(--zero) + ${h}% + 6px)` : `calc(var(--zero) - ${h}% - 1.7em)` }}>{short(v)}</b>
                </button>
              );
            })}
            <span>{SEASON[s]}</span>
          </div>
        ))}
      </div>
      <div className="keys">
        {KEYS.map((k) => <button key={k} aria-pressed={hot === k} onPointerEnter={() => setHot(k)} onClick={() => setHot(k)}><i style={{ background: LIGHT[k] }} />{POLICY_NAME[k]}</button>)}
      </div>
    </section>
  );
}
