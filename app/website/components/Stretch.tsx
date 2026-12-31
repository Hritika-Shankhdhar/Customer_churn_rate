"use client";
import { useEffect, useRef } from "react";

/** A headline whose letters widen near the pointer. Without a pointer, a slow wave runs through them. */
export default function Stretch({ lines, className = "", rest = 78 }: { lines: string[]; className?: string; rest?: number }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current!, chars = [...el.querySelectorAll<HTMLElement>("i")], now = chars.map(() => rest);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, seen = false, x = -1e4, y = -1e4;
    const move = (e: PointerEvent) => { if (e.pointerType !== "touch") { x = e.clientX; y = e.clientY; } };
    const loop = (t: number) => {
      raf = seen ? requestAnimationFrame(loop) : 0;
      const at = chars.map((c) => c.getBoundingClientRect());           // read everything first, then write
      const size = parseFloat(getComputedStyle(el).fontSize);
      chars.forEach((c, i) => {
        const d = Math.hypot(at[i].left + at[i].width / 2 - x, at[i].top + at[i].height / 2 - y) / size;
        const goal = rest + 62 * Math.exp(-d * d * 0.9) + 9 * Math.sin(t / 900 + i * 0.7);
        now[i] += (goal - now[i]) * 0.11;
        c.style.fontVariationSettings = `"wdth" ${now[i].toFixed(1)}`;
      });
    };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !raf) raf = requestAnimationFrame(loop); });
    io.observe(el); addEventListener("pointermove", move, { passive: true });
    return () => { io.disconnect(); cancelAnimationFrame(raf); removeEventListener("pointermove", move); };
  }, [rest]);
  return (
    <h2 ref={ref} className={`stretch ${className}`} aria-label={lines.join(" ")}>
      {lines.map((l) => <span key={l} aria-hidden>{[...l].map((c, i) => <i key={i} style={{ fontVariationSettings: `"wdth" ${rest}` }}>{c === " " ? "\u00a0" : c}</i>)}</span>)}
    </h2>
  );
}
