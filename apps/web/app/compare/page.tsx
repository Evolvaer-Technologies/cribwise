import { SiteFooter, SiteHeader } from "../site-frame";
import { Selection } from "./selection";
import { CompareBoard } from "./compare-board";
import "../landing.css";
import "./compare.css";

export const metadata = { title: "Compare houses" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ homes?: string }> }) {
  const { homes } = await searchParams;
  return <div className="landing compare-page">
    <SiteHeader active="compare" />
    {typeof homes === "string" ? <Selection ids={homes} /> : <CompareBoard />}
    <SiteFooter />
  </div>;
}
