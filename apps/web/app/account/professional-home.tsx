import { previewEnabled as viewingPreview } from "../viewings/model";
import { professionalAnalyticsEnabled, realProfessionalAnalyticsEnabled } from "../professional-analytics/service";
import { StudioSummary } from "../pulse-studio/dashboard";
import { studioEnabled } from "../pulse-studio/service";
import { DraftShelf } from "../professional-listings/drafts";
import { Portfolio } from "./portfolio";
import { ClaimPanel, type DashboardData } from "./claim-panel";
import Image from "next/image";
import Link from "next/link";
import { Kriby } from "../kriby";
import { SiteFooter } from "../site-frame";
import "./professional-home.css";

export function ProfessionalHome({ role, setup, dashboard, passports }: { passports: boolean; dashboard: DashboardData; role: "landlord" | "agent"; setup: boolean }) {
  const agent = role === "agent";
  const agencyProfile = "/profile#business-profile";
  const prepare = process.env.NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED === "true";
  if (!setup) {
    const tools = [
      ...(agent && dashboard.records?.length ? [{
        title: "Represented listings", href: "#portfolio-title", note: "Claim history",
        path: "M3 21h18M5 21V4h9v17m0-12h5v12M8 8h3m-3 4h3m-3 4h3",
      }] : []),
      { title: "Messages", href: "/messages", note: viewingPreview ? "Preview" : "Unavailable", path: "M3 4h18v13H9l-6 4zM7 9h10M7 13h6" },
      ...(viewingPreview ? [{ title: "Viewings", href: "/viewings", note: "Preview", path: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 15h3" }] : []),
      { title: "Analytics and demand", href: "/professional-analytics", note: !professionalAnalyticsEnabled ? "Unavailable" : realProfessionalAnalyticsEnabled ? undefined : "Preview", path: "M4 3v17h17M9 15v-4m5 4V5m5 10V8" },
      ...(agent ? [{ title: "Agency profile", href: agencyProfile, note: "Private preview",
        path: "M3 5h18v14H3zM6 9h4v4H6zM6 16h5m3-7h4m-4 4h4",
      }] : []),
      { title: "Account settings", href: "/profile", path: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0" },
      { title: "Notifications", href: "/notifications", path: "M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20h4" },
    ];
    return <div className="landing cw-home">
      <div className="cw-wrap professional" data-welcome="false">
        <header className="workspace-title">
          <h1>{agent ? "Agent dashboard" : "Landlord dashboard"}</h1>
          {prepare ? <Link className="cw-pill blue" href="/professional-listings/new">
            Prepare listing · Preview →
          </Link> : !!dashboard.records?.length && <a className="cw-pill blue" href="#portfolio-title">
            View portfolio ↓
          </a>}
        </header>
        <div className="professional-overview">
          <ClaimPanel {...dashboard} />
          <nav aria-label="Property tools" className="workspace-tools">
            <h2>Quick actions</h2>
            {tools.map(tool=><Link href={tool.href} key={tool.href}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={tool.path}/></svg>
              <span>{tool.title}{tool.note && <small>{tool.note}</small>}</span>
              <span aria-hidden="true">↗</span>
            </Link>)}
          </nav>
        </div>
        {prepare && <DraftShelf />}
        {!!dashboard.records?.length && <Portfolio records={dashboard.records} agent={agent} passports={passports} />}
        {studioEnabled && <StudioSummary role={role}/>}
        <div className="workspace-resources">
          <Link href="/community/discover">Local discussions ↗</Link>
          <Link href="/houses">Browse advertised homes ↗</Link>
          {!dashboard.claims && <Link href="/profile#verification-title">Contributor review ↗</Link>}
        </div>
        <p className="workspace-note">Direct publishing and live enquiries aren’t available yet.</p>
      </div>
      <Kriby /><SiteFooter />
    </div>;
  }
  const {claims, verification} = dashboard;
  const claim = !claims
    ? ["Check claim history", "History unavailable. Open your profile to retry."]
    : claims.pending || verification === "pending"
    ? ["Review pending request", "Your request is under review. No need to submit again."]
    : claims.total === 0 && verification === "unverified"
    ? ["Find an existing listing", agent ? "Search for a home you represent and request a review." : "Search for a home you let and request a review."]
    : ["View review status", "Check contributor and listing reviews in your profile."];
  const actions = [
    { title: "Analytics and demand", text: "Explore simulated professional performance and aggregate demand.", href: "/professional-analytics", image: "plan-examples" },
    { title: "Local discussions", text: "See what renters are asking in your area.", href: "/community/discover", image: "plan-community" },
    { title: "Browse advertised homes", text: "Explore the public catalogue separately from your workspace.", href: "/houses", image: "plan-examples" },
  ];
  return <div className="landing cw-home">
    <div className="cw-wrap professional" data-welcome={setup}>
      <div className="professional-overview">
        <section className="professional-hero">
          <div>
            <p className="cw-kicker">{agent ? "Property agent" : "Landlord"} · Welcome</p>
            <h1>{agent ? "Welcome to your agent workspace." : "Welcome to your landlord workspace."}</h1>
            <p className="professional-summary">{agent
              ? "A place for the properties and listings you represent."
              : "A place for the properties and listings you let."}</p>
            <Link href="/" className="cw-pill">Continue to workspace →</Link>
          </div>
        </section>
      </div>
      <section className="professional-publishing" aria-labelledby="professional-publishing-title">
        <h2 className="display" id="professional-publishing-title">Where would you like to start?</h2>
        <div className="listing-start">
          {agent && <Link href={agencyProfile}>
            <Image src="/landing/plan-group.webp" width={112} height={112} alt="" />
            <span><strong>Preview your agency →</strong>Try an agency name, service area and introduction in private.</span>
          </Link>}
          <Link href="/profile#verification-title">
            <Image src="/landing/plan-houses.webp" width={112} height={112} alt="" />
            <span><strong>{claim[0]} →</strong>{claim[1]}</span>
          </Link>
          {prepare && <Link href="/professional-listings/new">
            <Image src="/landing/moving-day.webp" width={112} height={112} alt="" />
            <span><strong>Prepare a draft · Preview →</strong>
              {agent ? "Practise preparing a listing for a client." : "Try adding your property details and rent."} Refreshing clears drafts.
            </span>
          </Link>}
        </div>
        <p>Listing publication and live enquiries are unavailable.</p>
      </section>
      <nav aria-label="Property tools">
        {actions.map(action => <Link key={action.href} href={action.href} prefetch={false}>
          <Image src={`/landing/${action.image}.webp`} width={112} height={112} alt="" />
          <span><strong className="display">{action.title}</strong>{action.text}</span>
          <b aria-hidden="true">↗</b>
        </Link>)}
      </nav>
      <p>Signing up does not verify your identity or give you authority over a listing.</p>
    </div>
  </div>;
}
