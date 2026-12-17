import Image from "next/image";
import type { ReactNode } from "react";

export function GroupHero({ label, title, description, children }: {
  label: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return <section className="cw-wrap flat-cover">
    <div className="flat-hero">
      <Image src="/landing/moving-day.webp" width={960} height={540} alt=""
        sizes="(max-width: 1400px) 92vw, 1248px" preload />
      <div>
        <p className="cw-kicker">{label}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  </section>;
}
