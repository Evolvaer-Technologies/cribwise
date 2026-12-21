import { Suspense } from "react";
import { CheckoutReturn } from "./return-page";
import "../pricing.css";

export const metadata = { title: "Purchase status" };

export default function CheckoutReturnRoute() {
  return <Suspense fallback={<main className="pricing-page"><p>Loading purchase status…</p></main>}>
    <CheckoutReturn />
  </Suspense>;
}
