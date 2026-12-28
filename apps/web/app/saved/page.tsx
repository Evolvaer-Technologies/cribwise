import { SiteFooter } from "../site-frame";
import "./saved.css";
import { SavedList } from "./saved-list";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Saved", robots: { index: false, follow: false } };

export default async function SavedPage() {
  return (
    <div className="landing cw-home saved-page">
      <SavedList feed={await loadListings()} />
      <SiteFooter />
    </div>
  );
}
