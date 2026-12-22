import { notFound } from "next/navigation";
import Link from "next/link";
import { areaGuides, pageMetadata, schema } from "@/lib/server/growth-pages";
export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>};
async function reviewed({params}:Props) {
  const {slug}=await params;
  const guide=(await areaGuides()).find(g=>g.slug===slug);
  if(!guide) notFound();
  return {...guide,title:guide.area+" advertised rent guide",description:"A reviewed snapshot of "+guide.listings+
    " published whole-property rents in "+guide.area+", including sources and comparison guidance."};
}
export async function generateMetadata(props:Props) {
  const g=await reviewed(props);
  return pageMetadata("/areas/"+g.slug,g.title,g.description);
}
export default async function AreaGuide(props:Props){
  const g=await reviewed(props);
  return <article className="content">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schema("WebPage","/areas/"+g.slug,g.title,g.description)}}/>
    <p className="eyebrow">Reviewed {g.reviewed_at.slice(0,10)}</p>
    <h1>{g.title}</h1>
    <p>{g.editorial}</p>
    <h2>What the listings show</h2>
    <p>The median advertised weekly rent was <strong>£{(g.weekly_minor/100).toFixed(2)}</strong> across {g.listings} whole-property listings observed between {g.earliest.slice(0,10)} and {g.latest.slice(0,10)}.</p>
    <p>These asking rents cover a limited sample. Property size, bill inclusion and contract length vary. They cannot establish an agreed rent or predict the cost of a particular home.</p>
    <h2>Sources</h2>{g.attribution.map(a=><p key={a}>{a}</p>)}
    <Link href="/tools/rent">Compare weekly and contract rent</Link>
  </article>;
}
