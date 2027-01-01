import { previewEnabled as viewingPreview } from "../viewings/model";
import { StudioSummary } from "../pulse-studio/dashboard";
import { studioEnabled } from "../pulse-studio/service";
import { Portfolio } from "./portfolio";
import { ClaimPanel, type DashboardData } from "./claim-panel";
import Image from "next/image";
import Link from "next/link";
import { Kriby } from "../kriby";
import { SiteFooter } from "../site-frame";
import "./professional-home.css";

export function ProfessionalHome({ role, setup, dashboard, passports }: { passports: boolean; dashboard: DashboardData; role: "landlord" | "agent"; setup: boolean }) {
  const agent = role === "agent";
  const showVerification = !dashboard.claims;
  const actions = [
    { title: "Listing verification", text: agent ? "Request verification for a listing you represent." : "Request verification for a property you own.", href: "/profile#verification-title", image: "plan-houses" },
    { title: "Analytics and demand", text: "Explore simulated professional performance and aggregate demand.", href: "/professional-analytics", image: "plan-examples" },
    { title: "Local discussions", text: "See what renters are asking in your area.", href: "/community/discover", image: "plan-community" },
    { title: "Rental listings", text: "Explore advertised rents and property details.", href: "/houses", image: "plan-examples" },
  ];
  return <div className="landing cw-home">
    <div className="cw-wrap professional" data-welcome={setup}>
      <div className="professional-overview">
        <section className="professional-hero">
          {!setup && <Image src={agent ? "/landing/plan-examples.webp" : "/landing/plan-houses.webp"} fill priority alt="" sizes="(max-width: 900px) 100vw, 60vw" />}
          <div>
            <p className="cw-kicker">{agent ? "Property agent" : "Landlord"} · {setup ? "Welcome" : "Workspace"}</p>
            <h1>{setup ? "Where would you like to start?" : agent ? "Your local rental market." : "Your properties, your neighbourhood."}</h1>
            {!setup && <p className="professional-summary">{agent
              ? "Track claims for the listings you represent."
              : "Track your claims and explore nearby rental listings."}</p>}
            {setup ? <Link href="/" className="cw-pill">Skip to home →</Link> :
              showVerification && <Link href="/profile#verification-title" className="cw-pill">Review verification →</Link>}
          </div>
        </section>
        {!setup && <ClaimPanel {...dashboard} />}
      </div>
      {!setup && viewingPreview && <Link className="cw-pill blue" href="/viewings">Messages &amp; viewings · Preview →</Link>}
      {!setup && studioEnabled && <StudioSummary role={role}/>}
      {!setup && dashboard.records?.length ? <Portfolio records={dashboard.records} agent={agent} passports={passports} /> : null}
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
