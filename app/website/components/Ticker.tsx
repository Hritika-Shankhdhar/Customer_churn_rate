"use client";
import { useEffect, useRef } from "react";
import gsap from "gsap";

/** A number that rolls to its new value. */
export default function Ticker({ value, format, duration = 0.7 }: { value: number; format: (v: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null), now = useRef({ v: value });
  useEffect(() => {
    const t = gsap.to(now.current, { v: value, duration, ease: "power3.out", onUpdate: () => { ref.current!.textContent = format(now.current.v); } });
    return () => { t.kill(); };
  }, [value, format, duration]);
  return <span ref={ref} suppressHydrationWarning>{format(now.current.v)}</span>;
}
