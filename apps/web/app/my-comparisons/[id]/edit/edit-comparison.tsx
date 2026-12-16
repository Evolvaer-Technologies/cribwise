"use client";

import { useLibrary } from "../../../library";


import Link from "next/link";
import { CreateComparison } from "../../../create/create-comparison";


export function EditComparison({ id }: { id: string }) {
  const { comparisons, ready } = useLibrary();
  const comparison = comparisons.find(item => item.id === id);
  if (!ready) return <section className="content"><p>Loading comparison…</p></section>;
  if (!comparison) return (
    <section className="content">
      <h1>Comparison unavailable</h1>
      <p>Check that you’re signed in to the right account. Guest comparisons expire when you close or reload the tab.</p>
      <Link href="/my-comparisons">My comparisons</Link>
    </section>
  );

  return <CreateComparison key={comparison.id} initial={comparison} />;
}
