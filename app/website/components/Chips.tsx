import { SEASON } from "@/lib/data";
import type { DealState } from "@/lib/useDeal";

export default function Chips({ d }: { d: DealState }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Test season">
      {SEASON.map((name, i) => <button key={name} role="radio" aria-checked={i === d.season} onClick={() => d.setSeason(i)}>{name}</button>)}
    </div>
  );
}
