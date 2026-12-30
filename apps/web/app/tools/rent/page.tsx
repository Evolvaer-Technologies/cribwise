import Image from "next/image";
import { SiteFooter } from "../../site-frame";
import "../../landing.css";
import "./rent.css";
import Link from "next/link";
import { areaGuides, pageMetadata, schema } from "@/lib/server/growth-pages";
import { Calculators } from "./calculators";
export const dynamic="force-dynamic";
const title="Weekly rent and contract calculator";
const description="Convert weekly rent to a monthly average and compare the total rent across different contract lengths.";
export const metadata=pageMetadata("/tools/rent",title,description);
export default async function RentTools(){
  const guides=await areaGuides();
  return <div className="landing cw-home">
    <article className="cw-wrap rent-tool">
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schema("WebApplication","/tools/rent",title,description)}}/>
      <header className="rent-hero">
        <Image src="/landing/plan-houses.webp" alt="" fill sizes="(max-width:1100px) 95vw, 1024px" priority />
        <p className="cw-kicker">Free rental tools</p>
        <h1>{title}</h1>
        <p>Try the example or enter your figures. They stay in this tab.</p>
      </header>
      <Calculators />
      <details>
        <summary>How the numbers work</summary>
        <p>Contract rent is weekly rent × paid weeks. The monthly average uses 52 weeks ÷ 12. Your payment schedule may differ.</p>
        <p>We divide the first contract total by the alternative weeks and round down to a penny for the weekly limit.</p>
        <p>Compare both rents per person or both for the whole home. Check bills, travel, deposits and gaps between tenancies separately.</p>
      </details>
      {guides.length > 0 && <section><h2>Reviewed area guides</h2>
        {guides.map(g => <p key={g.slug}><Link href={"/areas/"+g.slug}>{g.area} advertised rents</Link></p>)}
      </section>}
      <div className="rent-links">
        <Link className="cw-pill blue" href="/houses">Browse homes →</Link>
        <Link href="/how-it-works">How to compare costs</Link>
      </div>
    </article>
    <SiteFooter />
  </div>;
}
