import { publicUrl } from "@/lib/server/growth-pages";
import Image from "next/image";
import Link from "next/link";
import { SiteFooter } from "../site-frame";
import { GuideActions, RentExample, WalkSteps } from "./guide-tools";
import "../landing.css";
import "./walkthrough.css";

export const metadata = {
  title: "How Kribwise works",
  alternates: {canonical:publicUrl("/how-it-works")},
  description: "Compare rental homes anywhere. Learn how to check rent, bills and travel time, then choose a home on your own or with others.",
};

export default function HowItWorks() {
  return <div className="landing cw-home walkthrough">
    <section className="cream">
      <div className="cw-wrap walk-intro">
        <Image src="/demo/studio-v2.png" alt="" width={960} height={720} sizes="(max-width: 760px) 92vw, 544px" preload />
        <div>
          <p className="cw-kicker">How it works</p>
          <h1>Two homes.<br />One decision.</h1>
          <p>Compare rent, bills and travel time before you choose.</p>
          <nav className="walk-jumps" aria-label="Explore the guide">
            <a href="#steps-title">Four steps ↓</a>
            <a href="#cost-example">Cost example ↓</a>
          </nav>
          <GuideActions />
        </div>
      </div>
    </section>
    <section className="cw-wrap walk-steps" aria-labelledby="steps-title">
      <h2 id="steps-title" tabIndex={-1}>From shortlist to decision</h2>
      <WalkSteps />
    </section>
    <section className="walk-example" id="cost-example" tabIndex={-1} aria-labelledby="cost-title">
      <div className="cw-wrap">
        <div>
          <p className="cw-kicker">Try an example</p>
          <h2 id="cost-title">Which home costs less?</h2>
          <p>Switch to full contract to see how the number of weeks changes the result.</p>
          <p>Example prices in pounds (£). Bills included, deposits separate.</p>
          <Link href="/tools/rent">Try the rent calculator →</Link>
        </div>
        <RentExample />
      </div>
    </section>
    <section className="cw-wrap walk-finish">
      <h2>Already have two places in mind?</h2>
      <GuideActions />
    </section>
    <SiteFooter />
  </div>;
}
