import { SiteFooter, SiteHeader } from "../site-frame";
import { HouseFeed } from "./house-feed";
import "../landing.css";
import "./houses.css";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Homes to rent in Manchester and Salford" };

export default async function Houses({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const where = typeof q === "string" ? q.trim() : "";
  return <div className="landing house-feed">
    <SiteHeader active="houses" />
    <HouseFeed key={where} where={where} feed={await loadListings()} />
    <SiteFooter />
  </div>;
}
