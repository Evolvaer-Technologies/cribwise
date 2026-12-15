import { SiteFooter, SiteHeader } from "../site-frame";
import { CompareBoard } from "./compare-board";
import "../landing.css";
import "./compare.css";

export const metadata = { title: "Compare houses" };

export default function ComparePage() {
  return <div className="landing compare-page">
    <SiteHeader active="compare" />
    <CompareBoard />
    <SiteFooter />
  </div>;
}
