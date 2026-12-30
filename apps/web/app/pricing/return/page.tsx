import { Suspense } from "react";
import { CheckoutReturn } from "./return-page";
import "../pricing.css";
import "../plans.css";

export const metadata = { title: "Purchase status" };

export default function CheckoutReturnRoute() {
  return <Suspense fallback={<div className="cw-wrap"><p>Loading purchase status…</p></div>}>
    <CheckoutReturn />
  </Suspense>;
}
