import { publicUrl } from "@/lib/server/growth-pages";
import Image from "next/image";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../site-frame";
import { GuideActions, RentExample } from "./guide-tools";
import "../landing.css";
import "./walkthrough.css";

export const metadata = {
  title: "How Kribwise works",
  alternates: {canonical:publicUrl("/how-it-works")},
  description: "Compare rental homes anywhere. Learn how to check rent, bills and travel time, then choose a home on your own or with others.",
};

const steps = [
  {
    title: "Add your homes",
    photo: "plan-houses",
    text: "Start with two or more places. Paste a public listing link or enter the details yourself. You can compare homes on the same street or in different cities.",
    href: "/houses", label: "Browse houses",
  },
  {
    title: "Check the details",
    photo: "plan-budget",
    text: "Check the weekly rent, bills and contract length against each listing. Leave anything you’re unsure of blank. Add a photo to help you remember each place.",
    href: "#cost-example", label: "Try the cost example",
  },
  {
    title: "Compare side by side",
    photo: "plan-examples",
    text: "Look at the rent for the whole contract. Add a destination to compare journeys using the same travel mode. Your notes can help you weigh up the differences.",
    href: "/c/demo", label: "View a sample comparison",
  },
  {
    title: "Choose your favourite",
    photo: "plan-group",
    text: "Keep your choice and reasons private. Want a second opinion? Sign in and copy a saved comparison into a private group. Your group sees the homes and notes. Your decision stays private.",
    href: "/groups", label: "Explore groups",
  },
];

export default function HowItWorks() {
  return <div className="landing cw-home walkthrough">
    <SiteHeader />
    <section className="cream">
      <div className="cw-wrap walk-intro">
        <Image src="/demo/studio-v2.png" alt="" width={960} height={720} sizes="(max-width: 760px) 92vw, 544px" preload />
        <div>
          <p className="cw-kicker">How it works</p>
          <h1>Compare homes,<br />wherever you’re moving.</h1>
          <p>Bring your listings together and see what each home costs, how long the journey takes and what’s still worth asking at a viewing.</p>
          <GuideActions />
        </div>
      </div>
    </section>
    <section className="cw-wrap walk-steps" aria-labelledby="steps-title">
      <h2 id="steps-title">From shortlist to decision</h2>
      <ol>
        {steps.map(({ title, photo, text, href, label }, index) =>
          <li key={title}>
            <Image src={`/landing/${photo}.webp`} alt="" width={720} height={420}
              sizes="(max-width: 540px) 92vw, (max-width: 1250px) 45vw, 534px" />
            <div>
              <h3><span>{index + 1}</span>{title}</h3>
              <p>{text}</p>
              <Link href={href}>{label} →</Link>
            </div>
          </li>)}
      </ol>
    </section>
    <section className="walk-example" id="cost-example" aria-labelledby="cost-title">
      <div className="cw-wrap">
        <div>
          <p className="cw-kicker">Try an example</p>
          <h2 id="cost-title">Which home costs less?</h2>
          <p>A lower weekly rent can cost more over a longer contract. Switch between weekly and full contract costs to see how the two homes compare.</p>
          <p>Both examples include bills. Deposits are separate. Kribwise uses pounds (£), so enter costs in pounds for every home you compare.</p>
        </div>
        <RentExample />
        <Link href="/tools/rent">Try the weekly rent and contract calculator</Link>
      </div>
    </section>
    <section className="cw-wrap walk-finish">
      <h2>Already have two places in mind?</h2>
      <GuideActions />
    </section>
    <SiteFooter />
  </div>;
}
