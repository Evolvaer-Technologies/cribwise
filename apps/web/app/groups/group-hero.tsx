import Image from "next/image";
import type { ReactNode } from "react";

export function GroupHero({ label, title, description, children }: {
  label: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return <section className="cream">
    <div className="cw-wrap flat-hero">
      <Image src="/landing/moving-day.webp" width={960} height={540} alt=""
        sizes="(max-width: 760px) 92vw, 510px" preload />
      <div>
        <p className="cw-kicker">{label}</p>
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </div>
    </div>
  </section>;
}
