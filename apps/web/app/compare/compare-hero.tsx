import Image from "next/image";
import type { ReactNode } from "react";

export function CompareHero({ children }: { children: ReactNode }) {
  return (
    <section className="compare-hero">
      <Image src="/landing/plan-examples.webp" alt="" fill sizes="100vw" preload />
      <div className="cw-wrap compare-heading">{children}</div>
    </section>
  );
}
