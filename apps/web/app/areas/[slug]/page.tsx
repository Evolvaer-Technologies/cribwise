import "../../landing.css";
import "./guide.css";
import { SiteFooter } from "../../site-frame";
import { RentSnapshot } from "./rent-snapshot";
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
const calendar = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function GuideDate({ value }: { value: string }) {
  const day = value.slice(0, 10);
  const date = new Date(day);
  return Number.isNaN(date.valueOf()) ? <>Date unavailable</> : <time dateTime={day}>{calendar.format(date)}</time>;
}

export default async function AreaGuide(props: Props) {
  const g = await reviewed(props);
  return <div className="landing cw-home">
    <article className="cw-wrap area-guide">
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schema("WebPage","/areas/"+g.slug,g.title,g.description)}}/>
      <header className="guide-hero">
        <div>
          <p className="cw-kicker">Advertised rent guide</p>
          <h1>{g.area}</h1>
          <p>Reviewed <GuideDate value={g.reviewed_at} /></p>
        </div>
        <svg viewBox="0 0 340 160" aria-hidden="true" fill="none">
          <circle cx="263" cy="46" r="36" fill="#ffda51"/>
          <path fill="#a9baff" d="M110 154V20h90v134z"/>
          <path stroke="#12121b" strokeWidth="14" strokeDasharray="13 13" d="M122 43h68M122 70h68M122 97h68M122 124h68"/>
          <path fill="#ff79a8" d="M22 154V86l54-45 54 45v68z"/>
          <path fill="#fff6db" d="M180 154V99l52-47 52 47v55z"/>
          <path fill="#12121b" d="M46 95h22v23H46zM84 95h24v59H84zM201 108h22v46h-22zM241 108h22v22h-22z"/>
          <path stroke="#12121b" strokeWidth="6" d="m13 91 63-53 62 53m34 12 60-54 61 54"/>
          <circle cx="306" cy="111" r="26" fill="#55d7a5"/>
          <path stroke="#12121b" strokeWidth="5" d="M306 154v-48m0 19 12-12"/>
          <path stroke="white" strokeWidth="4" strokeLinecap="round" d="M6 155h328"/>
        </svg>
      </header>
      <div className="guide-grid">
        <RentSnapshot weekly={g.weekly_minor} listings={g.listings} />
        <section className="guide-evidence" aria-labelledby="guide-sources">
          <h2 id="guide-sources">Where the figures come from</h2>
          <dl>
            <div><dt>First observed</dt><dd><GuideDate value={g.earliest} /></dd></div>
            <div><dt>Last observed</dt><dd><GuideDate value={g.latest} /></dd></div>
          </dl>
          <h3>Sources</h3>
          <ul>{g.attribution.map(a => <li key={a}>{a}</li>)}</ul>
        </section>
      </div>
      <section className="guide-context">
        <h2>About {g.area}</h2>
        <p>{g.editorial}</p>
        <aside>These are asking rents. Home size, bills and contract length vary. The sample cannot tell you the agreed rent for a specific home.</aside>
      </section>
      <div className="guide-actions">
        <Link className="cw-pill blue" href="/tools/rent">Compare weekly and contract rent</Link>
        <Link href="/houses">Browse homes →</Link>
      </div>
    </article>
    <SiteFooter />
  </div>;
}
