import { ThemeSwitch } from "./theme-switch";
import Image from "next/image";
import Link from "next/link";
import "./landing.css";

const features = [
  ["Budget check", "Compare rent and estimated bills against your budget."],
  ["Commute", "Compare walking and bus times to campus."],
  ["Contract dates", "Spot 44 vs 51 week lets at a glance."],
  ["Deposits", "Compare what you pay up front."],
  ["Shared notes", "Keep questions, viewing times and details for every house in one place."],
];

const votes = [["Maya", "The Mill"], ["Jonas", "The Mill"], ["Priya", "Oak House"], ["Sam", "Waiting…"]];

function Brand() {
  return <Link className="cw-brand" href="/">Cribwise</Link>;
}

function Chart() {
  return <figure className="cw-chart">
    <figcaption>Total over contract (sample)</figcaption>
    <div className="cw-key"><span>Rent</span><span>Bills</span></div>
    <div className="cw-plot">
      {[8000, 6000, 4000, 2000, 0].map(value =>
        <div className="cw-line" key={value}>£{value.toLocaleString("en-GB")}</div>)}
      <div className="cw-bars">
        <div style={{height:"90.5%"}} title="Oak House · £7,240 including bills"><span>Oak House</span></div>
        <div style={{height:"80.3%"}} title="The Mill · £5,624 rent + £800 bills"><span>The Mill</span></div>
      </div>
    </div>
    <p className="sr-only">Oak House costs £7,240 including bills. The Mill costs £5,624 in rent plus £800 for bills, saving £816.</p>
  </figure>;
}

export default function Home() {
  return <div className="landing">
    <header className="cw-wrap cw-header">
      <Brand />
      <nav aria-label="Main navigation">
        <Link href="/houses">Houses</Link><Link href="/create">Compare</Link>
        <Link href="/groups">My group</Link><a href="#budget">Budget</a>
      </nav>
      <ThemeSwitch />
      <Link href="/groups">Log in</Link><Link className="cw-pill dark" href="/groups">Join free</Link>
    </header>
    <section className="cream">
      <div className="cw-wrap cw-hero">
        <div>
          <p className="cw-kicker">For students, by students</p>
          <h1>Find the house.<br />Split the bills.<br />Skip the drama.</h1>
          <p>Compare the real cost of any student house, then let your housemates weigh in before anyone signs a thing.</p>
          <div className="cw-actions">
            <Link className="cw-pill blue" href="/groups">Start a group</Link>
            <Link className="cw-pill white" href="/create">Paste a listing</Link>
          </div>
          <small>Free for students. No card needed.</small>
        </div>
        <div className="cw-photo">
          <Image src="/landing/housemates.png" width={874} height={653} alt="Four housemates comparing listings over pizza" preload />
          <div className="cw-sticker yellow">3 of 4 housemates<br />voted The Mill</div>
          <div className="cw-sticker white">Oak House vs The Mill<strong>£128/wk</strong><b>Bills in · saves £816</b></div>
        </div>
      </div>
    </section>
    <div className="cw-wrap cw-sites"><span>Listing links</span>{["Rightmove","SpareRoom","Amber","StuRents","OpenRent"].map(site => <b key={site}>{site}</b>)}</div>
    <section className="cw-wrap cw-section" id="how">
      <p className="cw-kicker">How it works</p>
      <h2>From 40 browser tabs<br />to one decision.</h2>
      <div className="cw-steps">
        <article className="blue"><h3>Paste</h3><p>Drop in a listing link. We’ll pull out rent, bills and contract length where available.</p>
          <Link href="/create" className="white">rightmove.co.uk/properties/…<b className="blue">Add listing</b></Link></article>
        <article className="yellow"><h3>Compare</h3><p>See the full cost over the whole contract, plus the commute to campus.</p>
          <div className="white">Total cost<div><strong>£6,424</strong><b>12 min walk</b></div></div></article>
        <article className="pink"><h3>Decide</h3><p>Share with your group. Compare notes and agree on a place together.</p>
          <div className="white"><div className="cw-dots">{votes.map(([name]) => <i key={name} />)}</div>3 of 4 voted · example</div></article>
      </div>
    </section>
    <section className="blue" id="budget">
      <div className="cw-wrap cw-section cw-budget">
        <div><p className="cw-kicker">The real price</p>
          <h2>The advertised rent isn’t the rent.</h2>
          <p>Bills, deposits and a 51-week contract change the maths. Compare full contract costs and see deposits separately.</p>
          <Link className="cw-pill yellow" href="/houses">Try a comparison</Link>
        </div>
        <Chart />
      </div>
    </section>
    <section className="yellow">
      <div className="cw-wrap cw-section cw-group">
        <Image src="/landing/vote.png" width={653} height={874} alt="Three students looking at a phone together" />
        <div><p className="cw-kicker">Group decisions · example</p>
          <h2>Decide together, not in a group chat.</h2>
          <ul>{votes.map(([name, choice]) => <li key={name}><i />{name}<span>{choice}</span></li>)}</ul>
        </div>
      </div>
    </section>
    <section className="cw-wrap cw-section">
      <p className="cw-kicker">Built for student life</p>
      <h2>Everything your house hunt needs.</h2>
      <div className="cw-features">{features.map(([title, text], i) =>
        <article className={["dark","pink","cream","cream","blue"][i]} key={title}><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>
    <section className="dark">
      <div className="cw-wrap cw-section cw-end">
        <div><h2>Your next house is<br />one paste away.</h2><Link className="cw-pill yellow" href="/groups">Start a group</Link></div>
        <div aria-hidden="true" className="blue"><strong className="pink">Sorted.</strong></div>
      </div>
    </section>
    <footer><div className="cw-wrap"><div><Brand /><p>Made for students.</p></div>
      <Link href="/how-it-works">How it works</Link><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link>
    </div></footer>
  </div>;
}
