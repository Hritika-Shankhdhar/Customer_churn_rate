"use client";
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Data } from "@/lib/data";
import { breakEven, DEAL, evaluatePolicy } from "@/lib/policy";
import type { Stage } from "@/lib/stage";
import Glass from "./Glass";
import Stretch from "./Stretch";

export default function Finale({ data, stage }: { data: Data; stage: Stage | null }) {
  const root = useRef<HTMLElement>(null), w = data.windows[3];
  const even = breakEven(w, evaluatePolicy(w, "C", { ...DEAL, budget: w.budget }).picked, DEAL);

  useGSAP(() => {
    const at = { trigger: root.current, start: "top 85%", end: "top top", scrub: true };
    gsap.fromTo(".flood", { clipPath: "circle(0% at 50% 100%)" }, { clipPath: "circle(160% at 50% 100%)", ease: "power1.in", scrollTrigger: at });
    if (stage) gsap.fromTo(stage, { finale: 0 }, { finale: 1, ease: "none", immediateRender: false, scrollTrigger: { ...at } });
    gsap.from(root.current!.querySelectorAll(".stretch span"), { yPercent: 60, autoAlpha: 0, stagger: 0.1, duration: 1, ease: "expo.out", scrollTrigger: { trigger: root.current, start: "top 35%", toggleActions: "play none none reverse" } });
  }, { dependencies: [stage], revertOnUpdate: true });

  return (
    <section ref={root} className="finale">
      <Stretch lines={["Test it", "small first."]} rest={92} />
      <Glass className="lead" bend={110} blur={5}><p>It pays only if the offer wins back more than {(even * 100).toFixed(1)}% of leavers.</p></Glass>
      <footer><span>Simulated on real UK shop sales, 2009–2011. No offers were sent.</span><a href="#top">Back to top ↑</a></footer>
    </section>
  );
}
