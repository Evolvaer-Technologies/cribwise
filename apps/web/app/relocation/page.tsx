import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../site-frame";
import { Workspace } from "./workspace";
import "../landing.css";
import "../pricing/pricing.css";
import "./relocation.css";

export const metadata = { title: "Relocation", robots: { index: false, follow: false } };

export default function RelocationPage() {
  if (process.env.NEXT_PUBLIC_RELOCATION_ENABLED !== "true") notFound();
  return <div className="landing cw-home">
    <SiteHeader active="account" />
    <main className="relocation"><Workspace /></main>
    <SiteFooter />
  </div>;
}
