"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DARK, loadData, roi, pounds, SEASON, type Data } from "@/lib/data";
import { expectedValue, KEYS } from "@/lib/policy";
import { useDeal } from "@/lib/useDeal";
import Chips from "./Chips";
import Curve from "./Curve";
import Field from "./Field";
import Glass from "./Glass";
import Knobs from "./Knobs";
import Ticker from "./Ticker";

const IDEA = { A: "A. Heuristic: longest since last purchase", B: "B. Churn-only: highest chance of leaving", C: "C. Expected value: risk × money, minus the cost" };

export default function Calculator() {
  const [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { loadData().then(setData, () => setFailed(true)); }, []);
  return (
    <main className="tool">
      <header className="nav"><Glass className="pill"><nav aria-label="Pages"><Link href="/">← Home</Link><Link className="nav-tool" href="/calculator" aria-current="page">Calculator</Link></nav></Glass></header>
      {data ? <Tool data={data} /> : <p role="status">{failed ? "The data didn’t load. Refresh to try again." : "Loading customers…"}</p>}
    </main>
  );
}

function Tool({ data }: { data: Data }) {
  const d = useDeal(data), { w, deal, results } = d;
  const [j, setJ] = useState(2), [id, setId] = useState<number | null>(null), [own, setOwn] = useState<{ p: number; spend: number } | null>(null);
  const key = KEYS[j], now = results[j], spent = now.picked.length * deal.cost;
  const gain = (i: number) => expectedValue(w.p[i], w.spend90[i], deal);
  const top = useMemo(() => now.picked.slice(0, 8), [now]);
  const found = id === null ? -1 : w.id.indexOf(id), missing = id !== null && found < 0;
  const one = found >= 0 ? found : top[0];           // the customer you looked up, or the first on the list
  // the sum follows the chosen customer until you type your own numbers into it
  const p = own?.p ?? (one === undefined ? 0.5 : w.p[one]), spend = own?.spend ?? (one === undefined ? 400 : w.spend90[one]);
  const worth = expectedValue(p, spend, deal);
  const target = own || one === undefined ? worth > 0 : results[2].picked.includes(one);       // the same answer policy C gives
  const reason = target ? "The likely return beats the cost." : worth > 0 ? "Worth it, but the budget goes to better customers first." : "The likely return is less than the cost.";
  const look = (n: number) => { setId(n); setOwn(null); };
  const find = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const t = String(new FormData(e.currentTarget).get("id")).trim(); if (t) look(Number(t) || 0); };

  const download = () => {
    const rows = now.picked.map((i) => [w.id[i], w.p[i], w.spend90[i], gain(i).toFixed(2)].join(","));
    const url = URL.createObjectURL(new Blob([["customer_id,chance_of_leaving,spend_last_90_days,expected_gain", ...rows].join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `offers-${w.date}-${key}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="tool-grid">
      <aside><Knobs d={d} full /><button className="reset" onClick={d.reset}>Reset</button></aside>
      <div className="tool-main">
        <div className="answer">
          <h1 style={{ color: DARK[key] }}><span className="sr">Profit: </span><Ticker value={now.net} format={pounds} /></h1>
          <p>{now.picked.length
            ? <>Send <b>{now.picked.length.toLocaleString("en-GB")} {now.picked.length === 1 ? "offer" : "offers"}</b> for {pounds(spent)}. <b>{now.paid.length.toLocaleString("en-GB")}</b> would have paid off, bringing back {pounds(now.net + spent)}. <b>{roi(now)}</b>.</>
            : d.offers === 0 ? <>This budget is too small for even one offer.</> : <>Send nothing. At these settings, no customer is worth the cost.</>}</p>
        </div>
        <Curve d={d} />
        <Chips d={d} />
      </div>

      <div className="tool-more">
        <h2>Who should get them?</h2>
        <div className="versus" role="radiogroup" aria-label="Strategy">
          {KEYS.map((k, i) => (
            <button key={k} role="radio" aria-checked={i === j} onClick={() => { setJ(i); setId(null); setOwn(null); }} style={{ "--c": DARK[k] } as React.CSSProperties}>
              <i /><span className="v-name">{IDEA[k]}</span>
              <span className="wide">{results[i].picked.length} sent</span><span className="wide">{results[i].paid.length} paid off</span>
              <span><b>{pounds(results[i].net)}</b><small>{roi(results[i])}</small></span>
            </button>
          ))}
        </div>

        {one !== undefined && (
          <>
            <div className="list-head"><h2>First on the list</h2><button className="reset" onClick={download}>Download all {now.picked.length}</button></div>
            <table className="people">
              <thead><tr><th>Customer</th><th>Chance of leaving</th><th>Spent in 90 days</th><th>Expected gain</th></tr></thead>
              <tbody>
                {top.map((i) => (
                  <tr key={w.id[i]} className={!own && i === one ? "on" : ""} onClick={() => look(w.id[i])}>
                    <td><button aria-pressed={!own && i === one}>{w.id[i]}</button></td><td>{Math.round(w.p[i] * 100)}%</td><td>{pounds(w.spend90[i])}</td><td>{pounds(gain(i))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <h2>Look up any customer</h2>
        <form className="find" onSubmit={find}>
          <input name="id" inputMode="numeric" autoComplete="off" placeholder="Customer number" aria-label="Customer number" aria-invalid={missing} />
          <button>Find</button>
          <button type="button" onClick={() => look(w.id[Math.floor(Math.random() * w.id.length)])}>Surprise me</button>
        </form>
        {missing
          ? <p className="call" role="alert">No active customer has that number in {SEASON[d.season].replace(/ (\d\d)$/, " 20$1")}. Try {w.id[results[2].picked[0] ?? 0]}.</p>
          : <p className="call" aria-live="polite"><b className={target ? "yes" : ""}>{target ? "Target" : "Skip"}</b><span>{own ? "Your own numbers" : one === undefined ? "An example" : `Customer ${w.id[one]}`}. {reason}</span></p>}
        {!missing && <div className="sum">
          <span><Field label="Chance of leaving, percent" unit="%" value={+(p * 100).toFixed(1)} onChange={(v) => setOwn({ p: v / 100, spend })} min={0} max={100} /><small>chance of leaving</small></span><i>×</i>
          <span><Field label="Spend in 90 days, pounds" unit="£" value={Math.round(spend)} onChange={(v) => setOwn({ p, spend: v })} min={0} max={1e9} step={50} /><small>90-day spend</small></span><i>×</i>
          <span><Field label="Profit margin in the sum, percent" unit="%" value={+(deal.margin * 100).toFixed(2)} onChange={(v) => d.setDeal({ ...deal, margin: v / 100 })} min={0} max={100} /><small>margin</small></span><i>×</i>
          <span><Field label="Save rate in the sum, percent" unit="%" value={+(deal.save * 100).toFixed(2)} onChange={(v) => d.setDeal({ ...deal, save: v / 100 })} min={0} max={100} /><small>save rate</small></span><i>−</i>
          <span><Field label="Offer cost in the sum, pounds" unit="£" value={deal.cost} onChange={(v) => d.setDeal({ ...deal, cost: v })} min={1} max={1e6} step={1} /><small>cost</small></span><i>=</i>
          <output><b style={{ color: worth > 0 ? DARK.C : undefined }}>{pounds(worth)}</b><small>expected value</small></output>
        </div>}
        <p className="note">Tested on {w.id.length.toLocaleString("en-GB")} real customers from {SEASON[d.season].replace(/ (\d\d)$/, " 20$1")}. Profits are simulated, because no offers were really sent. The data is in pounds.</p>
      </div>
    </div>
  );
}
