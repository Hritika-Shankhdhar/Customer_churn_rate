"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Glass from "./Glass";

const LINKS = [["map", "Pick"], ["lab", "Deal"], ["seasons", "Proof"], ["person", "People"]] as const;

export default function Nav() {
  const [on, setOn] = useState(""), blob = useRef<HTMLSpanElement>(null), row = useRef<HTMLElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setOn((e.target as HTMLElement).dataset.nav!); }),
      { rootMargin: "-50% 0px -50% 0px" });
    document.querySelectorAll("[data-nav]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const a = row.current!.querySelector<HTMLElement>(`[href="#${on}"]`), b = blob.current!;
    b.style.opacity = a ? "1" : "0";
    if (a) { b.style.width = `${a.offsetWidth}px`; b.style.transform = `translateX(${a.offsetLeft}px)`; }
  }, [on]);

  return (
    <header className="nav">
      <Glass className="pill">
        <nav ref={row} aria-label="Sections">
          <span ref={blob} className="blob" aria-hidden />
          {LINKS.map(([id, name]) => <a key={id} href={`#${id}`} aria-current={on === id ? "true" : undefined}>{name}</a>)}
          <Link className="nav-tool" href="/calculator">Calculator</Link>
        </nav>
      </Glass>
    </header>
  );
}
