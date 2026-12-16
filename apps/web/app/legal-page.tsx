import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./site-frame";
import "./landing.css";
import "./legal.css";

export const operator = "Evolvaer team";
const email = "info@evolvaer.com";

export function Contact() {
  return <a href={`mailto:${email}`}>{email}</a>;
}

export function LegalPage({ privacy = false, summary, sections }: {
  privacy?: boolean;
  summary: string;
  sections: [string, string, ReactNode][];
}) {
  return <div className="landing cw-legal">
    <SiteHeader />
    <section className="cream">
      <div className="cw-wrap legal-intro">
        <p className="cw-kicker">Kribwise · Updated 16 December 2026</p>
        <h1>{privacy ? "Privacy policy" : "Terms of service"}</h1>
        <p>{summary}</p>
      </div>
    </section>
    <div className="cw-wrap legal-grid">
      <nav aria-label="On this page">
        <strong>On this page</strong>
        {sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        <Link className="cw-pill blue" href={privacy ? "/terms" : "/privacy"}>
          {privacy ? "Terms of service" : "Privacy policy"} →
        </Link>
      </nav>
      <article>
        {sections.map(([id, label, content]) => <section key={id} aria-labelledby={id}>
          <h2 id={id}>{label}</h2>
          {content}
        </section>)}
      </article>
    </div>
    <SiteFooter />
  </div>;
}
