import { SiteFooter } from "../../site-frame";
import "../../landing.css";
import "./sample.css";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import type { PublicComparison, PublicOption } from "@evolvaer/contracts";
import { sampleComparisons } from "../../../lib/demo-comparison";
import { getPublicComparison } from "../../../lib/public-comparisons";
import { PhotoGallery } from "./photo-gallery";
import { RelatedStrip } from "./related-strip";
import { RentBars } from "./rent-bars";
import { DemoVote } from "./demo-vote";
import { ShareComparison } from "./share-comparison";

export async function generateMetadata({ params }: { params: Promise<{ publicId: string }> }): Promise<Metadata> {
  const { publicId } = await params;
  const comparison = getPublicComparison(publicId);
  if (!comparison) return { title: "Comparison unavailable", robots: { index: false, follow: false } };

  const description = `Fictional sample: ${comparison.options[0].displayName} and ${comparison.options[1].displayName} on Kribwise.`;
  return {
    title: comparison.title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title: `${comparison.title} | Kribwise`, description, type: "website" },
  };
}

const billLabels = { included: "Included", excluded: "Excluded", partial: "Partially included" };
const areaKey = (area?: string) => area?.split(",")[0].trim().toLowerCase() ?? "";

function price(amount: number, currency: string) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
}

function rentSummary(comparison: PublicComparison) {
  const [a, b] = comparison.options;
  let summary = "Check the rent period for each home before comparing costs.";
  if (a.rent && b.rent && a.rent.currency === b.rent.currency && a.rent.period === b.rent.period) {
    const gap = Math.abs(Math.round(a.rent.amount * 100) - Math.round(b.rent.amount * 100)) / 100;
    const lower = a.rent.amount < b.rent.amount ? a : b;
    summary = gap ? `${lower.displayName} costs ${price(gap, a.rent.currency)} less per ${a.rent.period} in rent.`
      : "Both homes have the same rent.";
  }
  return summary;
}

function ComparisonSummary({ comparison }: { comparison: PublicComparison }) {
  const included = comparison.options.filter(option => option.bills === "included");
  return <section className="sample-summary cream" aria-label="Rent comparison">
    <div>
      <h2>{rentSummary(comparison)}</h2>
      <p>{included.length === 1 ? `Only ${included[0].displayName} lists bills as included.`
        : "Check which bills each rent covers."} Confirm extra costs before choosing.</p>
    </div>
    <a className="cw-pill blue" href="#vote">Try voting ↓</a>
    <RentBars homes={comparison.options.map(({ displayName, rent, contractWeeks }) => ({
      name: displayName, weeks: contractWeeks,
      weekly: rent?.currency === "GBP" && rent.period === "week" ? Math.round(rent.amount * 100) : null,
    }))} />
  </section>;
}

function OptionCard({ option }: { option: PublicOption }) {
  const sourceUrl = option.sourceUrl && /^https?:\/\//i.test(option.sourceUrl) ? option.sourceUrl : undefined;
  const photos = (option.gallery ?? []).filter((photo) => photo.url.startsWith("/demo/"));
  const { rent, contractWeeks } = option;

  return <article className="sample-home" aria-label={option.displayName}>
    <div className="sample-photos">
      <PhotoGallery photos={photos} />
      <span>Option {option.side}</span>
    </div>
    <div className="sample-name">
      <h2>{option.displayName}</h2>
      <p>{option.area ?? "Area unconfirmed"}</p>
    </div>
    <div className="sample-price">
      {rent ? <><strong className="display">{price(rent.amount, rent.currency)}</strong> per {rent.period}</> : "Rent unconfirmed"}
    </div>
    <dl>
      <div><dt>Bills</dt><dd>{option.bills ? billLabels[option.bills] : "Unconfirmed"}</dd></div>
      <div><dt>Room</dt><dd>{option.roomType ?? "Unconfirmed"}</dd></div>
      <div><dt>Contract</dt><dd>{contractWeeks ? `${contractWeeks} weeks` : "Unconfirmed"}</dd></div>
      <div><dt>Contract rent</dt><dd>{contractWeeks && rent?.period === "week"
        ? price(rent.amount * contractWeeks, rent.currency) : "Unknown"}</dd></div>
    </dl>
    {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer">Original listing ↗</a>}
  </article>;
}

export default async function ComparisonPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  const comparison = getPublicComparison(publicId);
  if (!comparison) notFound();
  const currentAreas = new Set(comparison.options.map((option) => areaKey(option.area)).filter(Boolean));
  const currentIndex = sampleComparisons.findIndex((item) => item.publicId === publicId);
  const related = sampleComparisons
    .map((item, index) => ({
      item,
      proximity: Math.abs(index - currentIndex),
      sharedAreas: item.options.filter((option) => currentAreas.has(areaKey(option.area))).length,
    }))
    .filter(({ item }) => item.publicId !== publicId)
    .sort((a, b) => b.sharedAreas - a.sharedAreas || a.proximity - b.proximity)
    .slice(0, 3)
    .map(({ item }) => item);

  return <div className="landing cw-home sample-page">
    <div className="cw-wrap sample-body">
      <div className="sample-top">
        <div>
          <p className="cw-kicker">Sample comparison</p>
          <h1>{comparison.title}</h1>
          <p>Two fictional homes with illustrative photos.</p>
        </div>
        <ShareComparison title={comparison.title} publicId={comparison.publicId}
          homes={comparison.options.map(option => ({ name: option.displayName, photo: option.gallery?.[0]?.url }))} />
      </div>
      <div className="sample-pair">
        {comparison.options.map(option => <OptionCard key={option.side} option={option} />)}
      </div>
      <ComparisonSummary comparison={comparison} />
      <DemoVote key={publicId} publicId={publicId} names={{ A: comparison.options[0].displayName, B: comparison.options[1].displayName }} />
      <details className="sample-checks">
        <summary>Before you choose</summary>
        <ul>
          <li>Check total costs, including bills and the deposit.</li>
          <li>Confirm contract dates and cancellation terms.</li>
          <li>Check the original listing and confirm missing details with the provider.</li>
        </ul>
        <Link href="/how-it-works">How it works →</Link>
      </details>
      <section className="sample-related" aria-labelledby="related-title">
        <h2 id="related-title">More sample comparisons</h2>
        <RelatedStrip>{related.map(item => <Link key={item.publicId} href={`/c/${item.publicId}`}>
          <div className="related-pair">
            {item.options.map(option => {
              const photo = option.gallery?.find(image => image.url.startsWith("/demo/"));
              return <div key={option.side}>
                {photo && <Image src={photo.url} alt="" width={320} height={230}
                  sizes="(max-width: 850px) 42vw, 180px" />}
                <span>{option.displayName}</span>
              </div>;
            })}
          </div>
          <strong>{item.title} <span aria-hidden="true">→</span></strong>
          <small>{rentSummary(item)}</small>
        </Link>)}</RelatedStrip>
      </section>
    </div>
    <SiteFooter />
  </div>;
}
