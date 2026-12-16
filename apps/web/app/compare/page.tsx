import { SiteFooter, SiteHeader } from "../site-frame";
import { loadListings } from "../../lib/server/listings";
import { Selection } from "./selection";
import { CompareBoard } from "./compare-board";
import "../landing.css";
import "./compare.css";

export const metadata = { title: "Compare houses" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ homes?: string; sample?: string }> }) {
  const enabled = !!(process.env.OPENAI_API_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const { homes, sample } = await searchParams;
  return <div className="landing cw-home compare-page">
    <SiteHeader active="compare" />
    {typeof homes === "string" ? <Selection enabled={enabled} ids={homes} feed={sample === "1" ? { mode: "sample", listings: [] } : await loadListings()} /> : <CompareBoard enabled={enabled} />}
    <SiteFooter />
  </div>;
}
