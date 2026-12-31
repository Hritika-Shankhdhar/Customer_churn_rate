"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { loadData, type Data } from "@/lib/data";
import { DEAL, evaluatePolicy } from "@/lib/policy";
import type { Stage } from "@/lib/stage";
import Finale from "./Finale";
import Hero from "./Hero";
import Lab from "./Lab";
import MapScene from "./MapScene";
import Nav from "./Nav";
import Person from "./Person";
import Proof from "./Proof";
import Seasons from "./Seasons";

gsap.registerPlugin(ScrollTrigger);

export default function Experience() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<Data | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.095, anchors: { duration: 1.6 } });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(tick); lenis.destroy(); };
  }, []);

  useEffect(() => {
    let live = true, made: Stage | null = null;
    (async () => {
      try {
        const [d, mod] = await Promise.all([loadData(), import("@/lib/stage"), document.fonts.ready]);
        if (!live) return;
        const w = d.windows[d.windows.length - 1];
        setData(d);
        // no WebGL: the page still works, only the coins are missing
        try { made = new mod.Stage(canvas.current!, w, evaluatePolicy(w, "C", { ...DEAL, budget: w.budget }).picked); setStage(made); }
        catch (e) { console.warn("3D is off:", e); }
        setState("ready");
      } catch (e) { console.error(e); if (live) setState("failed"); }
    })();
    return () => { live = false; made?.destroy(); };
  }, []);

  return (
    <>
      <div className="flood" aria-hidden />
      <canvas ref={canvas} className="stage" aria-hidden />
      <div className={`loader ${state}`} aria-live="polite">
        <i /><i />
        {state === "loading" && <b role="status" aria-label="Loading" />}
        {state === "failed" && <p>The data didn’t load. Refresh to try again.</p>}
      </div>
      {data && (
        <>
          <Nav />
          <main>
            <Hero data={data} stage={stage} />
            <MapScene data={data} stage={stage} />
            <Lab data={data} />
            <Seasons data={data} />
            <Proof data={data} />
            <Person data={data} />
            <Finale data={data} stage={stage} />
          </main>
        </>
      )}
    </>
  );
}
