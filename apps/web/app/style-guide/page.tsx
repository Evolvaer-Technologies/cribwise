import Link from "next/link";
import "./guide.css";

export const metadata = { title: "Style guide" };

const scale = [
  ["Hero", "hero", "76", "Find the house."],
  ["Large title", "large", "72", "Flat 4B"],
  ["Page title", "title", "52–62", "Compare houses"],
  ["Section", "section", "44–48", "Where the money goes"],
  ["Price", "stat", "48–60", "£7,242"],
  ["Card", "card", "28–34", "Oak House"],
  ["Logo", "logo", "24–26", "Kribwise"],
  ["Lead", "lead", "21–22", "Compare what each house costs over the full contract."],
  ["Body", "body", "16–19", "The rent includes water and electricity."],
  ["Button", "button", "17–20", "Start a group"],
  ["Caption", "caption", "14–15", "12 min walk"],
  ["Eyebrow", "caption", "13–15", "Shortlist"],
];

export default function Guide() {
  return <article className="guide content">
    <p className="eyebrow">Kribwise</p>
    <h1>Style guide</h1>
    <Link href="/style-guide/intelligence">Explore intelligence components · Demo</Link>
    <p>Use the appearance menu to preview both themes. Type sizes stay the same.</p>
    <h2>Typography</h2>
    <p>Poppins Bold uses −0.02em tracking and 1.06 line height. Inter covers regular, medium, semibold and bold. Uppercase labels use +0.12em tracking.</p>
    <p>Sizes below are for a 1440px screen. Samples scale with the window.</p>
    <dl>{scale.map(([role, token, size, sample]) =>
      <div key={role}>
        <dt>{role}<small>{size}px</small></dt>
        <dd className={role === "Eyebrow" ? "eyebrow" : token === "button" ? "guide-label" : ["body","caption","lead"].includes(token) ? "" : "display"}
          style={{ fontSize: `var(--${token}-size)` }}>{sample}</dd>
      </div>)}</dl>
    <h2>Colour palette</h2>
    <ul>{["Blue","Yellow","Pink","Green","Ink"].map(name =>
      <li key={name}><span style={{ background: `var(--${name.toLowerCase()})` }} />{name}</li>)}</ul>
    <h2>Landing page buttons</h2>
    <div className="guide-buttons">
      <Link className="cw-pill blue" href="/groups?private=1">Start a group</Link>
      <Link className="cw-pill white" href="/create">Paste a listing</Link>
      <Link className="cw-pill yellow" href="/houses">Try a comparison</Link>
    </div>
  </article>;
}
