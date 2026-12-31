"use client";
import { useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { pounds, type Data } from "@/lib/data";
import { DEAL, evaluatePolicy } from "@/lib/policy";
import type { Stage } from "@/lib/stage";
import Glass from "./Glass";

export default function Hero({ data, stage }: { data: Data; stage: Stage | null }) {
  const root = useRef<HTMLElement>(null), num = useRef<HTMLSpanElement>(null);
  const w = data.windows[3], best = evaluatePolicy(w, "C", { ...DEAL, budget: w.budget });
  const beats = [
    { v: w.id.length, t: "customers" },
    { v: w.left.reduce((a, b) => a + b, 0), t: "walked away" },
    { v: best.picked.length, t: "offers to give" },
    { v: Math.round(best.net), t: "it would have earned" },
  ];

  useGSAP(() => {
    const st = stage ?? ({ hero: 0 } as Stage), n = { v: 0 }, q = gsap.utils.selector(root);
    let money = false;
    const show = () => { num.current!.textContent = money ? pounds(n.v) : Math.round(n.v).toLocaleString("en-GB"); };
    gsap.from(q(".hero-title span"), { yPercent: 120, duration: 1.3, ease: "expo.out", stagger: 0.09, delay: 0.35 });

    const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: true },
      onUpdate: () => { money = tl.time() > 7; show(); } });
    const lines = q(".hero-title span");
    tl.to(lines[0], { xPercent: -130, duration: 1.3, ease: "power2.in" }, 0)
      .to(lines[1], { xPercent: 130, duration: 1.3, ease: "power2.in" }, 0.08)
      .to(lines[2], { xPercent: -130, duration: 1.3, ease: "power2.in" }, 0.16)
      .to(q(".intro"), { autoAlpha: 0, y: 90, duration: 0.5, ease: "power2.in" }, 0)
      .to(st, { hero: 1, duration: 1.7 }, 0.1)
      .fromTo(q(".count"), { yPercent: 70, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.7, ease: "power3.out" }, 1.3)
      .to(n, { v: beats[0].v, duration: 0.8, ease: "power2.out" }, 1.3)
      .to(st, { hero: 2, duration: 1.7 }, 2.8).to(n, { v: beats[1].v, duration: 1.2 }, 3)
      .to(st, { hero: 3, duration: 1.5 }, 5).to(n, { v: beats[2].v, duration: 1 }, 5.1)
      .to(st, { hero: 4, duration: 1.8 }, 7).to(n, { v: beats[3].v, duration: 1.3 }, 7.1)
      .to({}, { duration: 0.8 }, 9);
    // the words swap like a split-flap board
    const words = q(".beat b"), at = [1.4, 3.2, 5.3, 7.3];
    words.forEach((el, i) => {
      tl.fromTo(el, { yPercent: 110 }, { yPercent: 0, duration: 0.45, ease: "power3.out" }, at[i]);
      if (i < 3) tl.to(el, { yPercent: -110, duration: 0.45, ease: "power3.in" }, at[i + 1] - 0.35);
    });
  }, { scope: root, dependencies: [stage], revertOnUpdate: true });

  return (
    <section ref={root} className="hero" id="top">
      <div className="pin">
        <h1 className="hero-title" aria-label="Who’s worth saving?">{["Who’s", "worth", "saving?"].map((l) => <span key={l} aria-hidden>{l}</span>)}</h1>
        <Glass className="intro" bend={90} blur={4}>
          <p>A shop can afford {beats[2].v} offers for {beats[0].v.toLocaleString("en-GB")} customers. This finds who should get one.</p>
          <Link className="cta" href="/calculator">Open the calculator<i aria-hidden>→</i></Link>
        </Glass>
        <div className="count">
          <span ref={num} className="num">0</span>
          <span className="beat">{beats.map((b) => <b key={b.t}>{b.t}</b>)}</span>
        </div>
        <div className="wall-box" data-stage="wall" />
        <div className="pound-box" data-stage="pound" />
      </div>
    </section>
  );
}
