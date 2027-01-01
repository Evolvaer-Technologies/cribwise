import Link from "next/link";
import { catalog } from "../houses/catalog";
import { SiteFooter } from "../site-frame";
import { BudgetBoard } from "./budget-board";
import "../landing.css";
import "./budget.css";

export const metadata = { title: "Budget" };

export default async function BudgetPage({ searchParams }: {
  searchParams: Promise<{homes?: string | string[]; sample?: string | string[]}>;
}) {
  const {homes, sample} = await searchParams;
  const ids = new Set(sample === "1" && typeof homes === "string" ? homes.split(",") : []);
  const shortlist = catalog.filter(home => home.origin === "demo" && ids.has(home.id));
  const invalid = homes !== undefined && (shortlist.length < 2 || shortlist.length !== ids.size);
  return <div className="landing cw-home budget-page">
    {invalid ? <section className="cw-wrap budget-workspace">
      <h1>Shortlist unavailable</h1>
      <p>Choose at least two example homes to check their costs.</p>
      <Link className="cw-pill blue" href="/houses?sample=1">Browse example homes</Link>
    </section> : <BudgetBoard key={shortlist.map(home => home.id).join(",")}
      shortlist={shortlist.length ? shortlist : undefined} />}
    <SiteFooter />
  </div>;
}
