import { SiteFooter, SiteHeader } from "../site-frame";
import { HouseFeed } from "./house-feed";
import "../landing.css";
import "./houses.css";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Student houses in Manchester and Salford" };

export default async function Houses() {
  return <div className="landing house-feed">
    <SiteHeader active="houses" />
    <HouseFeed feed={await loadListings()} />
    <SiteFooter />
  </div>;
}
