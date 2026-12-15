import Link from "next/link";
import { sampleComparisons } from "../../lib/demo-comparison";
import { ComparisonBrowse } from "../comparison-browse";
import { HomeLocalComparisons } from "../home-local-comparisons";
import { RentPreview } from "../rent-preview";

export default function Houses() {
  const homes = sampleComparisons[0].options.map(option => ({
    name: option.displayName,
    rent: option.rent!.amount,
    weeks: option.contractWeeks!,
    photo: option.gallery![0].url,
  }));

  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">Student housing · Manchester & Salford</p>
          <h1>Two places.<br /><em>Which one fits?</em></h1>
          <p>Paste two listings to compare the full cost of rent and bills, your trip to campus and what you get for your money.</p>
          <div className="actions">
            <Link className="button" href="/create">Compare two places →</Link>
            <Link href="#comparisons">Explore examples</Link>
          </div>
        </div>
        <RentPreview homes={homes} />
      </section>
      <HomeLocalComparisons />
      <ComparisonBrowse />
    </>
  );
}
