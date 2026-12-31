"use client";
import { useId, useState } from "react";

type Props = { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: "£" | "%"; whole?: boolean };

const show = (v: number, whole?: boolean) => v.toLocaleString("en-GB", { maximumFractionDigits: whole ? 0 : 2 });

/** A number you can type. It accepts 3,405 or £3405 or 25%, updates as you type, and says so if the number can't be used. */
export default function Field({ label, value, onChange, min, max, step = 1, unit, whole }: Props) {
  const [draft, setDraft] = useState<string | null>(null), id = useId();
  const read = (t: string) => { const s = t.replace(/[£%,\s]/g, ""); return s === "" ? NaN : Number(s); };
  const n = draft === null ? value : read(draft), ok = n >= min && n <= max && (!whole || Number.isInteger(n));
  const text = draft ?? show(value, whole);

  const type = (t: string) => {
    setDraft(t);
    const v = read(t);
    if (v >= min && v <= max && (!whole || Number.isInteger(v))) onChange(v);
  };
  const nudge = (by: number) => { onChange(Math.min(max, Math.max(min, +(value + by * step).toFixed(4)))); setDraft(null); };

  return (
    <span className={`field ${ok ? "" : "bad"}`}>
      {unit === "£" && <i aria-hidden>£</i>}
      <input type="text" inputMode={whole ? "numeric" : "decimal"} autoComplete="off" aria-label={label} aria-invalid={!ok} aria-describedby={ok ? undefined : id}
        value={text} style={{ width: `${Math.max(1.6, text.length - 0.65 * (text.match(/[.,]/g)?.length ?? 0)) + 0.25}ch` }}
        onFocus={(e) => e.currentTarget.select()} onChange={(e) => type(e.target.value)} onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); nudge(e.key === "ArrowUp" ? 1 : -1); }
        }} />
      {unit === "%" && <i aria-hidden>%</i>}
      {!ok && <em id={id} role="alert">{whole ? "Whole number, " : ""}{show(min)} to {show(max)}</em>}
    </span>
  );
}
