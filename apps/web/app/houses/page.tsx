import { SiteFooter, SiteHeader } from "../site-frame";
import { HouseFeed } from "./house-feed";
import "../landing.css";
import "./houses.css";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Browse homes to rent" };

export default async function Houses({ searchParams }: { searchParams: Promise<{ q?: string; sample?: string }> }) {
  const { q, sample } = await searchParams;
  const where = typeof q === "string" ? q.trim() : "";
  return <div className="landing cw-home house-feed">
    <SiteHeader active="houses" />
    <HouseFeed key={JSON.stringify([where, sample])} where={where} demoSelected={sample === "1"} feed={sample === "1" ? {mode:"sample", listings:[]} : await loadListings()} />
    <SiteFooter />
  </div>;
}
