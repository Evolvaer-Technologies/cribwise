import Image from "next/image";
import Link from "next/link";
import { Kriby } from "../kriby";
import { SiteFooter } from "../site-frame";
import "./professional-home.css";

export function ProfessionalHome({ role, setup }: { role: "landlord" | "agent"; setup: boolean }) {
  const agent = role === "agent";
  const actions = [
    { title: "Listing verification", text: agent ? "Request verification for a listing you represent." : "Request verification for a property you own.", href: "/profile#verification-title", image: "plan-houses" },
    { title: "Local discussions", text: "See what renters are asking in your area.", href: "/community/discover", image: "plan-community" },
    { title: "Rental listings", text: "Explore advertised rents and property details.", href: "/houses", image: "plan-examples" },
  ];
  return <div className="landing cw-home">
    <div className="cw-wrap professional" data-welcome={setup}>
      <section className="professional-hero">
        {!setup && <Image src={agent ? "/landing/plan-examples.webp" : "/landing/plan-houses.webp"} fill priority alt="" sizes="(max-width: 1248px) 100vw, 1248px" />}
        <div>
          <p className="cw-kicker">{agent ? "Property agent" : "Landlord"} · {setup ? "Welcome" : "Workspace"}</p>
          <h1>{setup ? "Where would you like to start?" : agent ? "Your local rental market." : "Your properties, your neighbourhood."}</h1>
          {!setup && <p className="professional-summary">{agent
            ? "Review listing authority and explore local asking rents."
            : "Check your listing status and answer local renters’ questions."}</p>}
          {setup ? <Link href="/" className="cw-pill">Skip to home →</Link> :
            <Link href="/profile#verification-title" className="cw-pill">Review verification →</Link>}
        </div>
      </section>
      <nav aria-label="Property tools">
        {(setup ? actions : [...actions.slice(1), { title: "Notifications", text: "Check your latest updates.", href: "/notifications", image: "moving-day" }]).map(action => <Link key={action.href} href={action.href} prefetch={false}>
          <Image src={`/landing/${action.image}.webp`} width={112} height={112} alt="" />
          <span><strong className="display">{action.title}</strong>{action.text}</span>
          <b aria-hidden="true">↗</b>
        </Link>)}
      </nav>
      {setup && <p>Signing up doesn’t verify a listing. Each request is reviewed separately.</p>}
    </div>
    {!setup && <><Kriby /><SiteFooter /></>}
  </div>;
}
