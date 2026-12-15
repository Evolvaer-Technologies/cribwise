import { SiteFooter, SiteHeader } from "../site-frame";
import { HouseFeed } from "./house-feed";
import "../landing.css";
import "./houses.css";

export const metadata = { title: "Student houses in Manchester and Salford" };

export default function Houses() {
  return <div className="landing house-feed">
    <SiteHeader active="houses" />
    <HouseFeed />
    <SiteFooter />
  </div>;
}
