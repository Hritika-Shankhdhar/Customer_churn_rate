"use client";
import { useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Data } from "@/lib/data";
import { useDeal } from "@/lib/useDeal";
import Chips from "./Chips";
import Curve from "./Curve";
import Knobs from "./Knobs";

export default function Lab({ data }: { data: Data }) {
  const root = useRef<HTMLElement>(null), d = useDeal(data);
  useGSAP(() => {
    gsap.fromTo(root.current, { clipPath: "inset(22% 14% 0% 14%)" }, { clipPath: "inset(0% 0% 0% 0%)", ease: "none", scrollTrigger: { trigger: root.current, start: "top bottom", end: "top 10%", scrub: true } });
    gsap.from(".lab-title", { xPercent: -18, ease: "none", scrollTrigger: { trigger: root.current, start: "top bottom", end: "top top", scrub: true } });
  }, { scope: root });

  return (
    <section ref={root} className="lab" id="lab" data-nav="lab">
      <h2 className="lab-title">Change the deal</h2>
      <div className="lab-grid"><Curve d={d} /><Knobs d={d} /></div>
      <div className="lab-foot"><Chips d={d} /><Link className="cta" href="/calculator">Open full calculator<i aria-hidden>→</i></Link></div>
    </section>
  );
}
