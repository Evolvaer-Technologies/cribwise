import { SiteFooter } from "../site-frame";
import { BudgetBoard } from "./budget-board";
import "../landing.css";
import "./budget.css";

export const metadata = { title: "Budget" };

export default function BudgetPage() {
  return <div className="landing cw-home budget-page">
    <BudgetBoard />
    <SiteFooter />
  </div>;
}
