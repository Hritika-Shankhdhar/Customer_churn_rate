"use client";
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Data } from "@/lib/data";

const n = (v: number) => v.toLocaleString("en-GB");

/** Scrolling down moves these three posters sideways. */
export default function Proof({ data }: { data: Data }) {
  const root = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null), f = data.facts;
  const keep = Math.round((f.clean / f.raw) * 60);

  useGSAP(() => {
    const far = () => -(track.current!.scrollWidth - innerWidth);
    const slide = gsap.to(track.current, { x: far, ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: true, invalidateOnRefresh: true } });
    const lean = gsap.quickTo(track.current, "skewX", { duration: 0.5, ease: "power3" });
    let last = 0;
    const tick = () => { const x = gsap.getProperty(track.current, "x") as number; lean(gsap.utils.clamp(-5, 5, (x - last) * 0.12)); last = x; };
    gsap.ticker.add(tick);
    gsap.to(".slats i.out", { y: "70vh", rotate: () => gsap.utils.random(-50, 50), autoAlpha: 0, stagger: 0.04, ease: "power2.in", scrollTrigger: { trigger: root.current, start: "top 40%", end: "top -35%", scrub: true } });
    gsap.fromTo(".gate i", { scaleX: 0 }, { scaleX: 1, ease: "none", stagger: 0.12, scrollTrigger: { trigger: ".gate", containerAnimation: slide, start: "left 80%", end: "left 10%", scrub: true } });
    gsap.fromTo(".duel i", { scaleX: 0 }, { scaleX: 1, ease: "power2.out", stagger: 0.15, scrollTrigger: { trigger: ".duel", containerAnimation: slide, start: "left 90%", end: "left 35%", scrub: true } });
    return () => gsap.ticker.remove(tick);
  }, { scope: root });

  return (
    <section ref={root} className="proof" data-nav="seasons">
      <div className="pin">
        <div className="track" ref={track}>
          <article>
            <h3>{n(f.clean)}</h3><p>clean rows, from {n(f.raw)}</p>
            <div className="slats" aria-hidden>{Array.from({ length: 60 }, (_, i) => <i key={i} className={(i * 37) % 60 < 60 - keep ? "out" : ""} />)}</div>
          </article>
          <article>
            <h3>{n(f.changed)}</h3><p>of {n(f.checked)} values peeked at the future</p>
            <div className="gate" aria-hidden>{Array.from({ length: 5 }, (_, i) => <i key={i} style={{ width: `${28 + i * 11}%` }} />)}</div>
          </article>
          <article>
            <h3>{f.model.toFixed(2)}</h3><p>at spotting leavers. A coin flip is 0.50</p>
            <div className="duel">
              <span><i style={{ width: `${(f.model - 0.5) * 300}%` }} /><b>Model {f.model.toFixed(2)}</b></span>
              <span><i style={{ width: `${(f.rule - 0.5) * 300}%` }} /><b>Simple rule {f.rule.toFixed(2)}</b></span>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
