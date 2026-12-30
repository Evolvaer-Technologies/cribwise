import { Suspense } from "react";
import { RouteState } from "../route-state";
import { PartnerServices } from "../partners/services";
import { homesDirectory, homesEnabled } from "../../lib/server/homes";
import { SiteFooter } from "../site-frame";
import { HouseFeed } from "./house-feed";
import "../landing.css";
import "./houses.css";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Browse homes to rent" };

type HousesProps = { searchParams: Promise<{ q?: string; sample?: string }> };

export default function Houses(props: HousesProps) {
  return <Suspense fallback={<RouteState state="loading" title="Loading homes…" />}>
    <Catalogue {...props} />
  </Suspense>;
}

async function Catalogue({ searchParams }: HousesProps) {
  const { q, sample } = await searchParams;
  const where = typeof q === "string" ? q.trim() : "";
  const feed = sample === "1" ? { mode: "sample" as const, listings: [] } : await loadListings();
  const enabled = homesEnabled();
  const ids = new Set(feed.listings.map((home) => home.id));
  const records =
    enabled && feed.mode !== "sample"
      ? homesDirectory()
          .filter((row) => !row.listingId || ids.has(row.listingId))
          .map(({ photos, label, address, postcode, propertyId, listingId }) => ({
            photos: photos?.slice(0, 1),
            label,
            address,
            postcode,
            propertyId,
            listingId,
          }))
      : [];
  return (
    <div className="landing cw-home house-feed">
      <HouseFeed
        key={JSON.stringify([where, sample])}
        where={where}
        demoSelected={sample === "1"}
        feed={feed}
        discovery={enabled ? records : undefined}
      />
      {process.env.NEXT_PUBLIC_PARTNERS_ENABLED === "true" && feed.mode === "published" &&
        <PartnerServices context="housing" />}
      <SiteFooter />
    </div>
  );
}
