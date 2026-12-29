import Image from "next/image";
import Link from "next/link";
import { SiteFooter } from "../site-frame";
import { PricingPage } from "./pricing-page";
import "./pricing.css";
import "./plans.css";

export const metadata = { title: "Plans and pricing" };

export default function PricingRoute() {
  return <div className="landing cw-home plans">
    <div className="cw-wrap plans-content">
      <header className="plans-banner">
        <Image src="/landing/plan-budget.webp" alt="" fill sizes="(max-width:1100px) 92vw, 1088px" preload />
        <div>
          <p className="cw-kicker">Plans and pricing</p>
          <h1>Start for free.</h1>
          <Link className="cw-pill blue" href="/houses">Explore homes →</Link>
        </div>
      </header>
      <section className="plans-free" aria-labelledby="free-title">
        <h2 id="free-title">Included for free</h2>
        <ul>
          <li>Housing search</li>
          <li>Reviewed explanations</li>
        </ul>
      </section>
      <PricingPage />
    </div>
    <SiteFooter />
  </div>;
}
