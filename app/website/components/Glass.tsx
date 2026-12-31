"use client";
import { useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

// Liquid glass: the edges bend whatever is behind them, like a thick lens.
// A small picture says how far to shift each pixel (red = sideways, green = up/down) and an SVG filter applies it.
// Only Chromium browsers can bend the backdrop. Others get a plain frosted version from the CSS.
function lensMap(w: number, h: number, radius: number, bezel: number, bulge: number) {
  const c = document.createElement("canvas"), k = Math.min(1, 320 / Math.max(w, h));
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d")!, img = g.createImageData(c.width, c.height);
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const x = (i + 0.5) / k - w / 2, y = (j + 0.5) / k - h / 2;
    const qx = Math.abs(x) - (w / 2 - radius), qy = Math.abs(y) - (h / 2 - radius);
    const inside = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius);
    let nx = 0, ny = 0;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = (qx / l) * Math.sign(x); ny = (qy / l) * Math.sign(y); }
    else if (qx > qy) nx = Math.sign(x); else ny = Math.sign(y);
    const m = Math.max(0, 1 - inside / bezel) ** 2.2, o = (j * c.width + i) * 4;
    img.data[o] = 128 - 127 * (nx * m + (bulge * x) / (w / 2)); img.data[o + 1] = 128 - 127 * (ny * m + (bulge * y) / (h / 2));
    img.data[o + 2] = 128; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

type Props = HTMLAttributes<HTMLDivElement> & { children?: ReactNode; bend?: number; bulge?: number; blur?: number };

export default function Glass({ children, className = "", bend = 70, bulge = 0, blur = 2, ...rest }: Props) {
  const ref = useRef<HTMLDivElement>(null), id = "g" + useId().replace(/[^\w]/g, "");
  const [map, setMap] = useState<{ url: string; w: number; h: number } | null>(null);

  useEffect(() => {
    const el = ref.current!;
    const chromium = "userAgentData" in navigator || /Chrome\//.test(navigator.userAgent);
    const shine = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    addEventListener("pointermove", shine, { passive: true });
    let timer = 0;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!chromium || !w || !h) return;
        const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
        setMap({ url: lensMap(w, h, radius, Math.min(26, h / 2), bulge), w, h });
      }, 60);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(timer); removeEventListener("pointermove", shine); };
  }, [bulge]);

  const shift = (scale: number, name: string, keep: string) => (
    <>
      <feDisplacementMap in="soft" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" result={name + "0"} />
      <feColorMatrix in={name + "0"} values={keep} result={name} />
    </>
  );
  return (
    <div ref={ref} className={`glass ${className}`} {...rest}>
      {map && (
        <svg width="0" height="0" aria-hidden style={{ position: "absolute" }}>
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
            <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="soft" />
            {/* each colour bends a little differently, which gives the thin rainbow at the rim */}
            {shift(bend, "r", "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0")}
            {shift(bend * 0.93, "g", "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0")}
            {shift(bend * 0.86, "b", "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0")}
            <feBlend in="r" in2="g" mode="screen" result="rg" /><feBlend in="rg" in2="b" mode="screen" />
          </filter>
        </svg>
      )}
      <span className="glass-back" aria-hidden style={map ? { backdropFilter: `url(#${id}) saturate(1.35)` } : undefined} />
      {children}
    </div>
  );
}
