import { Homepage } from "./homepage";
import "./landing.css";

import { loadListings } from "../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = {
  title: { absolute: "Kribwise | Compare student housing costs with your housemates" },
  description: "Compare rent, bills, deposits and travel times for two or more student homes. Check the full contract cost and sign in to save your comparison.",
};

export default async function Home() {
  return <Homepage feed={await loadListings()} />;
}
