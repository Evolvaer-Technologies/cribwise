import Link from "next/link";
import { sampleComparisons } from "../../lib/demo-comparison";
import { ComparisonBrowse } from "../comparison-browse";
import { HomeLocalComparisons } from "../home-local-comparisons";
import { RentPreview } from "../rent-preview";
import { SiteFooter, SiteHeader } from "../site-frame";
import "../landing.css";
import "../houses/houses.css";
import "./examples.css";

export const metadata = { title: "Example comparisons" };

export default function Examples() {
  const homes = sampleComparisons[0].options.map(option => ({
    name: option.displayName,
    rent: option.rent!.amount,
    weeks: option.contractWeeks!,
    photo: option.gallery![0].url,
  }));

  return <div className="landing house-feed examples">
    <SiteHeader active="houses" />
    <section className="cream">
      <div className="cw-wrap example-hero">
        <div>
          <Link className="cw-kicker" href="/houses">← Back to houses</Link>
          <h1>Which place costs less?</h1>
          <p>One room has cheaper weekly rent. The other includes bills. Move the slider to see how the full contract costs compare.</p>
          <div className="example-actions">
            <a className="cw-pill blue" href="#comparisons">Explore examples</a>
            <Link className="cw-pill white" href="/create">Compare my own</Link>
          </div>
        </div>
        <RentPreview homes={homes} />
      </div>
    </section>
    <HomeLocalComparisons />
    <ComparisonBrowse />
    <section className="blue feed-import"><div className="cw-wrap">
      <h2>Got two places in mind?</h2>
      <Link className="cw-pill yellow" href="/create">Start a comparison</Link>
    </div></section>
    <SiteFooter />
  </div>;
}
