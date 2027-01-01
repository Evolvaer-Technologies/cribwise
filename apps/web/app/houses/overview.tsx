"use client";
import { weeklyTotal } from "@evolvaer/client/pricing";
import { GrowthContext } from "../growth-context";
import { measure } from "@/lib/growth";
import { AdditionalCosts } from "./services";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PropertyPassport } from "@evolvaer/contracts";
import type { Listing } from "./catalog";
import { useLibrary } from "../library";
import { total } from "../flat-demo";
import { ContextualHelp, PriceDisplay, ContractCost } from "../intelligence";
import { usePropertySavedState } from "../property-saved-state";

export function PassportToolbar({ home }: { home?: Listing }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bar.current;
    const passport = element?.closest<HTMLElement>(".pp");
    if (!element || !passport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      passport.style.setProperty("--pp-bar-height", element.offsetHeight + "px");
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      passport.style.removeProperty("--pp-bar-height");
    };
  }, []);
  return (
    <div className="pp-toolbar" ref={bar}>
      {home && <ListingActions home={home} />}
      <nav className="pp-jumps" aria-label="Passport sections">
        <a href="#pp-offers">Offers</a>
        <a href="#pp-costs">Living costs</a>
        <a href="#pp-details">Details &amp; evidence</a>
      </nav>
    </div>
  );
}

export function ListingActions({ home }: { home: Listing }) {
  const library = useLibrary();
  const savedState = usePropertySavedState();
  const sample = home.origin === "demo";
  const [message, setMessage] = useState("");
  async function toggle(kind: "house" | "tray") {
    setMessage("");
    try {
      const saving=kind==="house" && !savedState.isSaved(home);
      await savedState.toggle(home,kind);
      if(!sample && saving && library.signedIn) void measure("save",[home]);
      if (sample || !library.signedIn)
        setMessage("Selections last until you refresh or leave this tab.");
    } catch {
      setMessage("Couldn’t update your selection. Try again.");
    }
  }
  return (
    <div className="pp-actions">
      {(["house", "tray"] as const).map((kind) => {
        const active = kind==="house" ? savedState.isSaved(home) : savedState.isCompared(home);
        return (
          <button
            key={kind}
            className={kind === "tray" ? "pp-compare" : "pp-save"}
            aria-pressed={active}
            disabled={!sample && (!library.ready || library.busy)}
            onClick={() => toggle(kind)}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={active ? "M4 12l5 5L20 6" : kind === "house"
                ? "M12 21 4 13C-3 6 6-1 12 6c6-7 15 0 8 7Z" : "M12 4v16M4 12h16"} />
            </svg>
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
      {savedState.adapter.tray.length >= 2 && (
        <Link href={"/compare?homes=" + savedState.adapter.tray.join(",") + (sample ? "&sample=1" : "")}>
          Compare {savedState.adapter.tray.length} homes →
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
          <span>Bedrooms</span>
          <strong>{home?.beds ?? "Unavailable"}</strong>
        </div>
        <div>
          <span>Deposit</span>
          <strong>
            {home?.deposit != null ? <PriceDisplay amount={home.deposit} /> : "Unavailable"}
          </strong>
        </div>
      </div>
      {home && <p className="pp-basis">Price basis unconfirmed. Ask if rent is per person or per home.</p>}

      <div className="kw-panel kw-stack">
        <strong>
          {topics.length - missing.length} of {topics.length} key details reported
        </strong>
        <progress className="pp-completeness" aria-label="Reported listing details"
          max={topics.length} value={topics.length - missing.length} />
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
  const [contract, setContract] = useState(false);
  const cost = home && (contract ? total(home) : weeklyTotal(home));
  const rent = home && (contract ? total({ ...home, bills: 0 }) : home.rent);
  const bills = home && (contract ? total({ ...home, rent: 0 }) : home.bills);
  return (
    <section className="kw-panel kw-stack">
      <h2 id="pp-costs" tabIndex={-1}>Estimated living costs</h2>
      {home ? (
        <>
          <div className="pp-cost-period" role="group" aria-label="Cost period">
            <button type="button" aria-pressed={!contract} onClick={() => setContract(false)}>Weekly</button>
            <button type="button" aria-pressed={contract} onClick={() => setContract(true)}>Full term</button>
          </div>
          <div className="pp-weekly" role="group" aria-live="polite"
            aria-label={contract ? "Contract cost breakdown" : "Weekly cost breakdown"}>
            <div className="pp-cost-ring" style={{ background: cost && rent !== undefined
              ? `conic-gradient(var(--rent) ${100 * rent / cost}%, var(--bills) 0)`
              : "var(--kw-line)" }}>
              <div>
                <strong><PriceDisplay amount={cost} /></strong>
                <small>{contract ? "Over " + home.weeks + " weeks" : "Per week"}</small>
              </div>
            </div>
            <div className="pp-legend">
              <span>Rent <PriceDisplay amount={rent} /></span>
              <span>Bills <PriceDisplay amount={bills} /></span>
            </div>
          </div>
          {!contract && <ContractCost amount={total(home)} duration={home.weeks + " weeks"} />}
          <div className="pp-deposit">
            <strong>Deposit · {home.deposit == null ? "Unavailable" : <PriceDisplay amount={home.deposit} />}</strong>
            <p className="kw-caption">Deposit and unlisted costs are excluded from the estimate.</p>
          </div>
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
