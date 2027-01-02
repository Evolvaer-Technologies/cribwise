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
  const actions = [
    { title: "Existing listing claims", text: "Review claims for listings already in the public catalogue.", href: "/profile#verification-title", image: "plan-houses" },
    { title: "Analytics and demand", text: "Explore simulated professional performance and aggregate demand.", href: "/professional-analytics", image: "plan-examples" },
    { title: "Local discussions", text: "See what renters are asking in your area.", href: "/community/discover", image: "plan-community" },
    { title: "Browse advertised homes", text: "Explore the public catalogue separately from your workspace.", href: "/houses", image: "plan-examples" },
  ];
  return <div className="landing cw-home">
    <div className="cw-wrap professional" data-welcome={setup}>
      <div className="professional-overview">
        <section className="professional-hero">
          {!setup && <Image src={agent ? "/landing/plan-examples.webp" : "/landing/plan-houses.webp"} fill priority alt="" sizes="(max-width: 900px) 100vw, 60vw" />}
          <div>
            <p className="cw-kicker">{agent ? "Property agent" : "Landlord"} · {setup ? "Welcome" : "Workspace"}</p>
            <h1>{setup ? agent ? "Welcome to your agent workspace." : "Welcome to your landlord workspace." :
              agent ? "Your agent workspace." : "Your landlord workspace."}</h1>
            <p className="professional-summary">{agent
              ? "A place for the properties and listings you represent."
              : "A place for the properties and listings you let."}</p>
            {setup && <Link href="/" className="cw-pill">Continue to workspace →</Link>}
          </div>
        </section>
        {!setup && <ClaimPanel {...dashboard} />}
      </div>
      <section className="professional-publishing" aria-labelledby="professional-publishing-title">
        <h2 className="display" id="professional-publishing-title">Create and manage listings</h2>
        <p>Direct listing creation and publishing are not available yet. Existing listing claims are separate from publishing your own listings.</p>
        {process.env.NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED === "true" &&
          <Link className="cw-pill blue" href="/professional-listings/new">Try listing preparation · Preview →</Link>}
        <p>Messaging for enquiries is also unavailable; no enquiries can be sent from this workspace yet.</p>
      </section>
      {!setup && viewingPreview && <Link className="cw-pill blue" href="/viewings">Messages &amp; viewings · Preview →</Link>}
      {!setup && studioEnabled && <StudioSummary role={role}/>}
      {!setup && dashboard.records?.length ? <Portfolio records={dashboard.records} agent={agent} passports={passports} /> : null}
      <nav aria-label="Property tools">
        {(setup ? actions : [...actions, { title: "Notifications", text: "Check your latest updates.", href: "/notifications", image: "moving-day" }]).map(action => <Link key={action.href} href={action.href} prefetch={false}>
          <Image src={`/landing/${action.image}.webp`} width={112} height={112} alt="" />
          <span><strong className="display">{action.title}</strong>{action.text}</span>
          <b aria-hidden="true">↗</b>
        </Link>)}
      </nav>
      {setup && <p>Signing up does not verify your identity or give you authority over a listing.</p>}
    </div>
    {!setup && <><Kriby /><SiteFooter /></>}
  </div>;
}
