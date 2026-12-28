"use client";
import { weeklyTotal } from "@evolvaer/client/pricing";
import { GrowthContext } from "../growth-context";
import { measure } from "@/lib/growth";
import { AdditionalCosts } from "./services";
import { useState } from "react";
import Link from "next/link";
import type { PropertyPassport } from "@evolvaer/contracts";
import type { Listing } from "./catalog";
import { useLibrary } from "../library";
import { useFlatDemo, total } from "../flat-demo";
import { ContextualHelp, PriceDisplay, ContractCost } from "../intelligence";

export function ListingActions({ home }: { home: Listing }) {
  const library = useLibrary(),
    demo = useFlatDemo();
  const sample = home.origin === "demo";
  const selected = sample ? demo.marks : library;
  const [message, setMessage] = useState("");
  async function toggle(kind: "house" | "tray") {
    setMessage("");
    try {
      if (sample) demo.toggle(kind, home.id);
      else {
        const saving=kind==="house" && !library.house.includes(home.id);
        await library.toggle(kind, home);
        if(saving && library.signedIn) void measure("save",[home]);
      }
      if (sample || !library.signedIn)
        setMessage("Selections last until you refresh or leave this tab.");
    } catch {
      setMessage("Couldn’t update your selection. Try again.");
    }
  }
  return (
    <div className="pp-actions">
      {(["house", "tray"] as const).map((kind) => {
        const active = selected[kind].includes(home.id);
        return (
          <button
            key={kind}
            aria-pressed={active}
            disabled={!sample && (!library.ready || library.busy)}
            onClick={() => toggle(kind)}
          >
            {kind === "house"
              ? active
                ? "Saved"
                : "Save home"
              : active
                ? "Added to compare"
                : "Add to compare"}
          </button>
        );
      })}
      {selected.tray.length >= 2 && (
        <Link href={"/compare?homes=" + selected.tray.join(",") + (sample ? "&sample=1" : "")}>
          Compare {selected.tray.length} homes →
        </Link>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
export function Overview({ home, data }: { home?: Listing; data?: PropertyPassport | null }) {
  const facts = data?.facts ?? [];
  const topics: [string, boolean][] = [
    ["Rent", !!home || !!data?.offers.some((o) => o.priceStatus === "known")],
    ["Deposit", home?.deposit != null],
    [
      "Bedrooms",
      home?.beds != null || facts.some((f) => f.attribute === "bedrooms" && f.value !== null),
    ],
    ...(["epc", "council_tax", "broadband"] as const).map((key, i): [string, boolean] => [
      ["EPC", "Council tax", "Broadband"][i],
      facts.some((f) => f.attribute === key && f.value !== null),
    ]),
  ];
  const missing = topics.filter(([, known]) => !known).map(([title]) => title);
  return (
    <div className="kw-stack">
      <div className="pp-metrics">
        <div>
          <span>{home?.origin === "demo" ? "Example rent" : "Advertised rent"}</span>
          <strong>
            {home ? (
              <PriceDisplay amount={home.rent} period="week" />
            ) : data?.offers.some((o) => o.source === "advertised") ? (
              "See offers"
            ) : (
              "Unavailable"
            )}
          </strong>
        </div>
        <div>
          <span>Rent with bills</span>
          <strong>{home ? <PriceDisplay amount={weeklyTotal(home)} period="week" /> : "Unavailable"}</strong>
        </div>
        <div>
          <span>Listing bedrooms</span>
          <strong>{home?.beds ?? "Unavailable"}</strong>
        </div>
        <div>
          <span>Upfront deposit</span>
          <strong>
            {home?.deposit != null ? <PriceDisplay amount={home.deposit} /> : "Unavailable"}
          </strong>
        </div>
      </div>
      {home && <p className="pp-basis">Price basis unconfirmed. Ask if rent is per person or per home.</p>}
      <nav className="pp-jumps" aria-label="Passport sections">
        <a href="#pp-offers">Offers</a>
        <a href="#pp-costs">Living costs</a>
        <a href="#pp-details">Details &amp; evidence</a>
      </nav>
      <div className="kw-panel kw-stack">
        <strong>
          {topics.length - missing.length} of {topics.length} key details reported
        </strong>
        <ul className="pp-coverage" aria-label="Listing details">
          {topics.map(([title, known]) => (
            <li key={title} data-reported={known}>
              <span aria-hidden="true">{known ? "✓" : "?"}</span>
              {title}<span className="pp-sr">{known ? " reported" : " missing"}</span>
            </li>
          ))}
        </ul>
        {facts.some((f) => f.freshness === "stale" || f.verification === "disputed") && (
          <p>Some evidence is stale or disputed. Check the relevant sections before deciding.</p>
        )}
        <ContextualHelp label="How complete is this passport?">
          We count rent, deposit, bedrooms, EPC, council tax and broadband when reported. Details can be
          unverified or out of date. Check the source and date in Supporting evidence.
        </ContextualHelp>
      </div>
      {home && <GrowthContext homes={[home]}/>}
    </div>
  );
}
export function LivingCosts({ home, data }: { home?: Listing; data?: PropertyPassport | null }) {
  return (
    <section className="kw-panel kw-stack">
      <h2 id="pp-costs" tabIndex={-1}>Estimated living costs</h2>
      {home ? (
        <>
          <div className="pp-weekly" role="group" aria-label="Weekly cost breakdown">
            <strong><PriceDisplay amount={weeklyTotal(home)} period="week" /></strong>
            {weeklyTotal(home) > 0 && (
              <div className="pp-split" aria-hidden="true">
                <span style={{ flex: home.rent }} />
                <span style={{ flex: home.bills }} />
              </div>
            )}
            <div className="pp-legend">
              <span>Rent <PriceDisplay amount={home.rent} /></span>
              <span>Bills <PriceDisplay amount={home.bills} /></span>
            </div>
          </div>
          <ContractCost amount={total(home)} duration={home.weeks + " weeks"} />
          <p className="kw-caption">Excludes deposit and unlisted costs.</p>
          <ContextualHelp label="What’s included?">
            The estimate uses the listed weekly rent and bills over the advertised term. It excludes the
            deposit and any unlisted costs such as council tax or travel. Confirm the payment schedule
            with the advertiser.
          </ContextualHelp>
        </>
      ) : (
        <p>Estimate unavailable. Rent, bills and the contract term are needed.</p>
      )}
      {data && <AdditionalCosts facts={data.facts} />}
    </section>
  );
}
