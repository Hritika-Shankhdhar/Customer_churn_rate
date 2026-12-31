"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { DARK, POLICY_NAME, roi, pounds } from "@/lib/data";
import { KEYS, profitCurve } from "@/lib/policy";
import type { DealState } from "@/lib/useDeal";

const N = 90;

/** Profit after every offer, for each strategy. Drag the line to send more or fewer. */
export default function Curve({ d }: { d: DealState }) {
  const svg = useRef<SVGSVGElement>(null), grab = useRef(false), [size, setSize] = useState({ w: 800, h: 460 });
  const { w, deal, max, offers, setOffers, results: now } = d;

  const target = useMemo(() => {
    const y = KEYS.map((k) => profitCurve(w, k, deal, max, N)), flat = y.flat();
    return { y, lo: Math.min(...flat), hi: Math.max(...flat, 100) };
  }, [w, deal, max]);
  const [view, setView] = useState(target), live = useRef([...target.y.flat(), target.lo, target.hi]);
  useEffect(() => {                                 // lines bend to their new shape instead of jumping
    const goal = [...target.y.flat(), target.lo, target.hi], start = live.current.slice(), t = { k: 0 };
    const tw = gsap.to(t, { k: 1, duration: 0.55, ease: "power3.out", onUpdate: () => {
      const v = (live.current = goal.map((g, i) => start[i] + (g - start[i]) * t.k));
      setView({ y: KEYS.map((_, j) => v.slice(j * N, (j + 1) * N)), lo: v[N * 3], hi: v[N * 3 + 1] });
    } });
    return () => { tw.kill(); };
  }, [target]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(svg.current!); return () => ro.disconnect();
  }, []);

  const pad = { t: 26, b: 34 }, X = (v: number) => (v / max) * size.w, Y = (v: number) => pad.t + ((view.hi - v) / (view.hi - view.lo)) * (size.h - pad.t - pad.b);
  const drag = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); setOffers(((e.clientX - r.left) / r.width) * max); };
  const mx = X(offers), right = mx > size.w * 0.72;
  // keep the three value labels apart, in the same order as the lines
  const tags = KEYS.map((k, j) => ({ k, j, y: Y(now[j].net) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < 3; i++) tags[i].y = Math.max(tags[i].y, tags[i - 1].y + 24);
  for (let i = 2, floor = size.h - 24; i >= 0; i--, floor -= 24) tags[i].y = Math.min(tags[i].y, floor);     // and above the offers box
  const zero = Y(0), end = right ? mx - 18 : size.w, clear = !right || tags.every((t) => Math.abs(t.y - 13 - (zero - 8)) > 20);

  return (
    <svg ref={svg} className="curve" tabIndex={0} role="slider" aria-label="Offers to send" aria-valuemin={0} aria-valuemax={max} aria-valuenow={offers}
      aria-valuetext={`${offers} offers. ${KEYS.map((k, j) => `${POLICY_NAME[k]} ${pounds(now[j].net)}, ${roi(now[j])}`).join(", ")}`}
      onPointerDown={(e) => { grab.current = true; e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
      onPointerMove={(e) => { if (grab.current) drag(e); }} onPointerUp={() => { grab.current = false; }} onPointerCancel={() => { grab.current = false; }}
      onKeyDown={(e) => { const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d) { e.preventDefault(); setOffers(offers + d); } }}>
      <line x1={0} x2={size.w} y1={Y(0)} y2={Y(0)} className="zero" />
      {clear && <text x={end} y={zero - 8} textAnchor="end" className="tick">£0</text>}
      {!right && zero > 46 && <text x={size.w} y={12} textAnchor="end" className="tick">{pounds(view.hi)}</text>}
      {KEYS.map((k, j) => <polyline key={k} points={view.y[j].map((v, i) => `${((i / (N - 1)) * size.w).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")} stroke={DARK[k]} />)}
      <line x1={mx} x2={mx} y1={0} y2={size.h - 24} className="marker" />
      {KEYS.map((k, j) => <circle key={k} cx={mx} cy={Y(now[j].net)} r={7} fill={DARK[k]} />)}
      {tags.map(({ k, j, y }) => (
        <text key={k} x={mx + (right ? -18 : 18)} y={y - 13} textAnchor={right ? "end" : "start"} className="tag">
          <tspan fill={DARK[k]}>● </tspan>{pounds(now[j].net)}<tspan className="tag-name" dx={9}>{POLICY_NAME[k]}, {roi(now[j])}</tspan>
        </text>
      ))}
      <g className="handle" transform={`translate(${Math.min(size.w - 44, Math.max(44, mx))} ${size.h - 14})`}><rect x={-44} y={-14} width={88} height={28} /><text textAnchor="middle" y={5}>{offers.toLocaleString("en-GB")} offers</text></g>
    </svg>
  );
}
