import { SiteFooter, SiteHeader } from "../site-frame";
import { PersistentFeed } from "./persistent-feed";
import { CommunityFeed } from "./community-feed";
import "../landing.css";
import "./community.css";

export const metadata = { title: "Community" };

export default async function CommunityPage({
  searchParams,
}: {
  searchParams: Promise<{ sample?: string }>;
}) {
  const live = !!(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const demo = !live || (await searchParams).sample === "1";
  return (
    <div className="landing cw-home community">
      <SiteHeader active="community" />
      {demo ? <CommunityFeed live={live} /> : <PersistentFeed />}
      <SiteFooter />
    </div>
  );
}
