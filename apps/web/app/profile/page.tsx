import { GrowthSettings } from "./growth-settings";
import { SiteFooter, SiteHeader } from "../site-frame";
import { ProfileOverview } from "./profile-overview";
import "../landing.css";
import "./profile.css";

export const metadata = { title: "My profile", robots: { index: false, follow: false } };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  return <div className="landing cw-home profile-page">
    <SiteHeader active="account" />
    <ProfileOverview editBudget={edit === "budget"} />
    <GrowthSettings />
    <SiteFooter />
  </div>;
}
