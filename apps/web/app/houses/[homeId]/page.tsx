import { notFound } from "next/navigation";
import { RetryListings } from "../../retry-listings";
import Link from "next/link";
import { SiteFooter } from "../../site-frame";
import { homesDirectory, homesEnabled } from "../../../lib/server/homes";
import { publishedId } from "../../../lib/data-origin";
import { loadListings } from "../../../lib/server/listings";
import { catalog } from "../catalog";
import { PassportView } from "../passport-view";
import "../../landing.css";
import "../passport.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Property Passport" };

export default async function PropertyPage({ params }: { params: Promise<{ homeId: string }> }) {
  const { homeId } = await params;
  const demo = /^demo-[a-z0-9-]+$/.test(homeId);
  const example = demo && process.env.NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW === "fixture" &&
    catalog.some(home => home.origin === "demo" && homeId === "demo-" + home.id);
  if (!example && !homesEnabled()) notFound();
  const entry = demo ? undefined : homesDirectory().find(
    (item) => homeId === (item.listingId ?? "property-" + item.propertyId),
  );
  if (!demo && !entry && !publishedId(homeId)) notFound();
  const feed = publishedId(homeId) ? await loadListings(homeId) : null;
  const listing = feed?.listings.find((item) => item.id === homeId);
  if (feed && feed.mode !== "unavailable" && !listing) notFound();
  return (
    <div className="landing cw-home">
      <div className="cw-wrap pp kw-stack">
        <Link className="pp-back" href={demo ? "/houses?sample=1" : "/houses"}>
          ← Back to Homes
        </Link>
        {feed?.mode === "unavailable" ? (
          <div><p role="alert">Listing details are temporarily unavailable.</p><RetryListings /></div>
        ) : (
          <PassportView key={homeId} homeId={homeId} listing={listing} entry={entry} />
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
