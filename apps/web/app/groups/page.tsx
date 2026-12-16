import { SiteFooter, SiteHeader } from "../site-frame";
import { GroupsClient } from "./groups-client";
import { GroupBoard } from "./group-board";
import "../landing.css";
import "./group.css";

export const metadata = {
  title: "My group",
  robots: { index: false, follow: false },
};

export default async function GroupsPage({ searchParams }: {
  searchParams: Promise<{ invite?: string; private?: string }>;
}) {
  const params = await searchParams;
  if (params.invite || params.private) return <GroupsClient invite={params.invite} />;
  return <div className="landing cw-home flat">
    <SiteHeader active="group" />
    <GroupBoard />
    <SiteFooter />
  </div>;
}
