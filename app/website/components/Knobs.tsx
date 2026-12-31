"use client";
import type { DealState } from "@/lib/useDeal";
import Field from "./Field";
import Glass from "./Glass";
import Ticker from "./Ticker";

const KNOBS = [
  ["save", "Save rate", 0.01, 0.6, 0.01, "How often it keeps someone who was leaving"],
  ["margin", "Margin", 0.05, 0.6, 0.01, "What you keep from each £1 of sales"],
  ["cost", "Offer cost", 1, 50, 1, "The price of one offer"],
] as const;
const pct = (v: number) => `${v.toFixed(1)}%`;
const fill = (v: number, lo: number, hi: number) => ({ "--f": Math.min(1, Math.max(0, (v - lo) / (hi - lo))) }) as React.CSSProperties;

/** Type a value or drag its slider. Typing can go further than the slider. `full` adds the budget and a short explanation under each one. */
export default function Knobs({ d, full = false }: { d: DealState; full?: boolean }) {
  const { deal, setDeal, even } = d, top = d.max * deal.cost;
  return (
    <Glass className="knobs" bend={60}>
      {full && (
        <div className="knob">
          <div><span>Budget</span><Field label="Budget in pounds" unit="£" value={d.budget} onChange={d.setBudget} min={0} max={1e9} step={deal.cost} /></div>
          <span className="rail" style={fill(d.budget, deal.cost, top)}>
            <input type="range" aria-label="Budget slider" min={deal.cost} max={top} step={deal.cost} value={d.budget} onChange={(e) => d.setOffers(+e.target.value / deal.cost)} />
          </span>
          <small className="offers">Enough for <Field label="Number of offers" whole value={d.offers} onChange={(v) => d.setBudget(v * deal.cost)} min={0} max={d.w.id.length} /> offers</small>
        </div>
      )}
      {KNOBS.map(([k, name, lo, hi, step, help]) => (
        <div className="knob" key={k}>
          <div>
            <span>{name}</span>
            {k === "cost"
              ? <Field label="Offer cost in pounds" unit="£" value={deal.cost} onChange={(v) => setDeal({ ...deal, cost: v })} min={1} max={1e6} step={1} />
              : <Field label={`${name}, percent`} unit="%" value={+(deal[k] * 100).toFixed(2)} onChange={(v) => setDeal({ ...deal, [k]: v / 100 })} min={0} max={100} />}
          </div>
          <span className="rail" style={fill(deal[k], lo, hi)}>
            <input type="range" aria-label={`${name} slider`} min={lo} max={hi} step={step} value={deal[k]} onChange={(e) => setDeal({ ...deal, [k]: +e.target.value })} />
            {k === "save" && even >= lo && even <= hi && <i className="even" style={{ "--e": (even - lo) / (hi - lo) } as React.CSSProperties} />}
          </span>
          {full && <small>{help}</small>}
        </div>
      ))}
      <p>Breaks even at <b>{Number.isFinite(even) && even <= 1 ? <Ticker value={even * 100} format={pct} duration={0.4} /> : d.offers ? "never" : "–"}</b></p>
    </Glass>
  );
}
