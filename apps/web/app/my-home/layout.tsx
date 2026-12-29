import Image from "next/image";
import type { ReactNode } from "react";
import { SiteFooter } from "../site-frame";
import "./living.css";

export default function HomeLayout({ children }: { children: ReactNode }) {
  return <div className="landing cw-home">
    <div className="cw-wrap living home-dashboard">
      <header className="living-banner">
        <Image src="/landing/plan-houses.webp" alt="" fill sizes="(max-width:1100px) 92vw, 1024px" priority />
        <p className="cw-kicker">Private workspace</p>
        <h1>My Home</h1>
      </header>
      {children}
    </div>
    <SiteFooter />
  </div>;
}
