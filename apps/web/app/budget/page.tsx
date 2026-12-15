import { SiteFooter, SiteHeader } from "../site-frame";
import { BudgetBoard } from "./budget-board";
import "../landing.css";
import "./budget.css";

export const metadata = { title: "Budget" };

export default function BudgetPage() {
  return <div className="landing budget-page">
    <SiteHeader active="budget" />
    <BudgetBoard />
    <SiteFooter />
  </div>;
}
