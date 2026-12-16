import { SiteFooter, SiteHeader } from "../site-frame";
import { CommunityFeed } from "./community-feed";
import "../landing.css";
import "./community.css";

export const metadata = { title: "Community" };

export default function CommunityPage() {
  return <div className="landing cw-home community">
    <SiteHeader active="community" />
    <CommunityFeed />
    <SiteFooter />
  </div>;
}
