import { publicUrl } from "@/lib/server/growth-pages";
import { Homepage } from "./homepage";
import "./landing.css";

import { loadListings } from "../lib/server/listings";

export const dynamic = "force-dynamic";

export const metadata = {
  alternates: {canonical: publicUrl("/")},
  title: { absolute: "Kribwise | Compare rental homes and explore the renter community" },
  description: "Compare rent, bills, deposits and travel times for two or more homes. Explore sample community discussions and decide with your housemates.",
};

export default async function Home() {
  const enabled = !!(process.env.OPENAI_API_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return <Homepage assistantEnabled={enabled} feed={await loadListings()} />;
}
