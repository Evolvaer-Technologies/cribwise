import { SiteHeader, SiteFooter } from "../../site-frame";
import { SpaceDirectory } from "../space-directory";
import "../../landing.css";
import "../community.css";
import "../spaces.css";

export const metadata = { title: "Explore communities" };
export default async function CommunitySpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="landing cw-home community">
      <SiteHeader active="community" />
      <SpaceDirectory key={slug} route={slug} />
      <SiteFooter />
    </div>
  );
}
