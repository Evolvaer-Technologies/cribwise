import { SavedList } from "./saved-list";

import { loadListings } from "../../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = { title: "Saved comparisons" };

export default async function SavedPage() {
  return <SavedList feed={await loadListings()} />;
}
