import Link from "next/link";
import { areaGuides, pageMetadata, schema } from "@/lib/server/growth-pages";
import { Calculators } from "./calculators";
export const dynamic="force-dynamic";
const title="Weekly rent and contract calculator";
const description="Convert weekly rent to a monthly average and compare the total rent across different contract lengths.";
export const metadata=pageMetadata("/tools/rent",title,description);
export default async function RentTools(){
  const guides=await areaGuides();
  return <article className="content">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schema("WebApplication","/tools/rent",title,description)}}/>
    <p className="eyebrow">Free rental tools</p>
    <h1>{title}</h1>
    <p>Try the example or enter your own figures. Calculations stay in this tab.</p>
    <Calculators/>
    <h2>How to read the result</h2>
    <p>Contract rent multiplies weekly rent by paid weeks. The monthly figure uses 52 weeks divided by 12, so your payment schedule may differ.</p>
    <p>Compare the same room or household basis. Check bills, travel, deposits and any gap between tenancies separately.</p>
    {guides.length>0 && <><h2>Reviewed area guides</h2>{guides.map(g=><p key={g.slug}><Link href={"/areas/"+g.slug}>{g.area} advertised rents</Link></p>)}</>}
    <div className="actions"><Link href="/how-it-works">How to compare costs</Link><Link href="/houses">Browse homes</Link></div>
  </article>;
}
