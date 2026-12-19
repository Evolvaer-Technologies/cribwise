import { notFound } from "next/navigation";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "../../site-frame";
import { homesDirectory, homesEnabled } from "../../../lib/server/homes";
import { publishedId } from "../../../lib/data-origin";
import { loadListings } from "../../../lib/server/listings";
import { PassportView } from "../passport-view";
import "../../landing.css";
import "../passport.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Property Passport" };

export default async function PropertyPage({ params }: { params: Promise<{ homeId: string }> }) {
  if (!homesEnabled()) notFound();
  const { homeId } = await params;
  const demo = /^demo-[a-z0-9-]+$/.test(homeId);
  const entry = homesDirectory().find(
    (item) => homeId === (item.listingId ?? "property-" + item.propertyId),
  );
  if (!demo && !entry && !publishedId(homeId)) notFound();
  const feed = publishedId(homeId) ? await loadListings() : null;
  const listing = feed?.listings.find((item) => item.id === homeId);
  if (feed && feed.mode !== "unavailable" && !listing) notFound();
  return (
    <div className="landing cw-home">
      <SiteHeader active="houses" />
      <div className="cw-wrap pp kw-stack">
        <Link className="pp-back" href={demo ? "/houses?sample=1" : "/houses"}>
          ← Back to Homes
        </Link>
        {feed?.mode === "unavailable" ? (
          <p role="alert">Listing details are temporarily unavailable.</p>
        ) : (
          <PassportView key={homeId} homeId={homeId} listing={listing} entry={entry} />
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
