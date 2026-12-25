import { notFound } from "next/navigation";
import { SiteFooter } from "../site-frame";
import { MyHome } from "./workspace";
import "../landing.css";
import "./living.css";

export const metadata = { title: "My Home", robots: { index: false, follow: false } };

export default function HomePage() {
  if (process.env.NEXT_PUBLIC_LIVING_ENABLED !== "true") notFound();
  return <div className="landing cw-home">
    <main className="living"><MyHome /></main>
    <SiteFooter />
  </div>;
}
