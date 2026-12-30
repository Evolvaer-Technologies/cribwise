"use client";

import Image from "next/image";
import { total } from "@evolvaer/client/pricing";
import { useLibrary } from "../library";

import { SiteFooter } from "../site-frame";
import "../landing.css";
import "./create.css";
import { useAccount } from "../account-session";
import { usableListingUrl } from "../../lib/listing-url";
import { ComparisonTable } from "../my-comparisons/comparison-table";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { optionSide, type LocalComparison, type LocalOption } from "../../lib/local-comparisons";

import { DescribeOption } from "./describe-option";
import { emptyOption, type OptionInput } from "./draft";

function inputFromOption(option: LocalOption, index: number): OptionInput {
  return {
    key: index,
    originalSide: optionSide(index),
    name: option.name,
    area: option.area,
    weeklyRent: option.weeklyRent == null ? "" : String(option.weeklyRent),
    deposit: option.deposit == null ? "" : String(option.deposit),
    bills: option.bills,
    internet: option.internet,
    roomType: option.roomType,
    contractWeeks: option.contractWeeks == null ? "" : String(option.contractWeeks),
    commuteMinutes: option.commuteMinutes == null ? "" : String(option.commuteMinutes),
    commuteMode: option.commuteMode,
    pros: option.pros,
    concerns: option.concerns,
    reviewedByUser: option.reviewedByUser,
    listingUrl: option.sourceUrl ?? "",
    sourceUrl: option.sourceUrl ?? "",
    images: option.images ?? [],
  };
}

const toOption = (input: OptionInput): LocalOption => ({
  name: input.name.trim(),
  area: input.area.trim(),
  weeklyRent: input.weeklyRent === "" ? null : Number(input.weeklyRent),
  deposit: input.deposit === "" ? null : Number(input.deposit),
  bills: input.bills,
  internet: input.internet,
  roomType: input.roomType.trim(),
  contractWeeks: input.contractWeeks === "" ? null : Number(input.contractWeeks),
  commuteMinutes: input.commuteMinutes === "" ? null : Number(input.commuteMinutes),
  commuteMode: input.commuteMode,
  pros: input.pros.trim(),
  concerns: input.concerns.trim(),
  reviewedByUser: input.reviewedByUser,
  sourceUrl: input.sourceUrl || usableListingUrl(input.listingUrl),
  images: input.images,
});

const steps = [
  ["Places", "Which homes do you like?", "Name each home, paste a link or describe it to Kriby."],
  ["Costs", "What’s the rent?", "Enter what you know. Leave anything else blank."],
  ["Journey", "How would you get there?", "Use one destination for every home."],
  ["Review", "Check your shortlist.", "Tap a step to make changes."],
];

const stepPhotos = ["plan-houses", "plan-budget", "moving-day", "plan-examples"];
const journeyIcons = {
  walk: "M15 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M5 13l2-4 5-1 4 5h4M12 8l-2 7 5 3v4M10 15l-5 7",
  cycle: "M9 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0M23 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0M5 16l4-8h7l-5 8H5M11 16 7 5H5m14 11L15 4h3",
  transit: "M5 18V5q0-3 7-3t7 3v13H5ZM5 11h14M9 15h.1m5.9 0h.1M8 18l-2 4m10-4 2 4",
  drive: "M3 17v-6l3-7h12l3 7v6H3Zm0-6h18M5 17v3m14-3v3M7 14h1m8 0h1",
};

const journeyModes = [
  ["walk", "Walking"], ["cycle", "Cycling"], ["transit", "Public transport"], ["drive", "Driving"],
] as const;

function JourneySummary({ option, destination }: { option: OptionInput; destination: string }) {
  const mode = journeyModes.find(([key]) => key === option.commuteMode);
  const minutes = Number(option.commuteMinutes);
  const valid = Number.isInteger(minutes) && minutes >= 0 && minutes <= 240;
  const duration = !option.commuteMinutes ? "Time unknown" : valid ? `${minutes} min` : "Enter 0–240 whole minutes";
  if (!mode && !option.commuteMinutes) return null;

  return <div className="journey-preview" role="status" aria-label="Your journey estimate">
    <small>Your estimate</small>
    <div className="journey-path">
      <strong>{option.name.trim() || "Home"}</strong>
      <span>{mode?.[1] ?? "Mode unknown"} · {duration}</span>
      <strong>{destination.trim() || (option.commuteMinutes ? "Destination needed" : "No destination")}</strong>
    </div>
  </div>;
}

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

function rentPennies(weeklyRent: string) {
  const rent = Number(weeklyRent);
  const pennies = Math.round(rent * 100);
  return weeklyRent !== "" && rent >= 0 && pennies / 100 === rent && Number.isSafeInteger(pennies * 104)
    ? pennies : null;
}

function WeeklyRent({ id, value, change }: { id: string; value: string; change: (value: string) => void }) {
  const pennies = rentPennies(value);
  function adjust(delta: number) {
    const next = pennies === null ? null : pennies + delta;
    return <button type="button" aria-label={delta < 0 ? "Reduce weekly rent by £5" : "Increase weekly rent by £5"}
      disabled={next === null || next < 0 || !Number.isSafeInteger(next * 104)}
      onClick={() => next !== null && change((next / 100).toFixed(2))}>
      {delta < 0 ? "−£5" : "+£5"}
    </button>;
  }
  return <div className="rent-adjust">
    {adjust(-500)}
    <label>Weekly rent (£)<input id={id} type="number" inputMode="decimal" min="0" step="0.01"
      value={value} onChange={event => change(event.target.value)} placeholder="Unknown" /></label>
    {adjust(500)}
  </div>;
}

function RentSummary({ weeklyRent, contractWeeks, bills }: OptionInput) {
  const weeks = Number(contractWeeks);
  const rent = Number(weeklyRent);
  const knownRent = rentPennies(weeklyRent) !== null;
  const knownWeeks = Number.isInteger(weeks) && weeks > 0 && weeks <= 104;
  return <div className="rent-total" role="status">
    <span>Contract rent</span>
    {knownRent && knownWeeks ? <>
      <strong>{pounds.format(total({ rent, bills: 0, weeks }))}</strong>
      <small>{pounds.format(rent)} × {weeks} {weeks === 1 ? "week" : "weeks"}</small>
      <small>{{ unknown: "Bills unknown", included: "Bills included", partial: "Some bills extra", excluded: "Bills extra" }[bills]} · Deposit separate</small>
    </> : <small>{!knownRent && !knownWeeks ? "Add rent and weeks to see the total"
      : !knownRent ? "Enter weekly rent to see the total" : "Enter 1 to 104 weeks to see the total"}</small>}
  </div>;
}

function ReviewSummary({ homes, edit }: { homes: LocalOption[]; edit: (target?: string) => void }) {
  const rents = homes.flatMap(home => home.weeklyRent === null ? [] : [Math.round(home.weeklyRent * 100)]);
  const missing = homes.length - rents.length;
  const low = rents.length ? Math.min(...rents) : null;
  const high = rents.length ? Math.max(...rents) : null;
  const differentLengths = new Set(homes.flatMap(home => home.contractWeeks === null ? [] : [home.contractWeeks])).size > 1;
  return <section className="review-summary" aria-labelledby="review-heading">
    <div>
      <p className="cw-kicker">Weekly rent · {homes.length} homes</p>
      <h2 id="review-heading">{low === null || high === null ? "No rents entered yet"
        : low !== high ? `${pounds.format(low / 100)} – ${pounds.format(high / 100)}`
        : missing ? `${pounds.format(low / 100)} known rent`
        : `${pounds.format(low / 100)} at every home`}</h2>
      {missing > 0 && <p>Rent missing for {missing} {missing === 1 ? "home" : "homes"}.</p>}
      {differentLengths && <p>Contract lengths differ. Check the weeks alongside total rent.</p>}
      <p>Extra bills and deposits are separate.</p>
    </div>
    <button type="button" onClick={() => edit()}>Edit costs <span aria-hidden="true">→</span></button>
    <ul className="review-bars" aria-label="Weekly rent by home">
      {homes.map((home, index) => {
        const amount = home.weeklyRent === null ? null : Math.round(home.weeklyRent * 100);
        const weeks = home.contractWeeks;
        const side = optionSide(index);
        const missingField = amount === null ? "rent" : weeks === null ? "weeks" : null;
        return <li key={side}>
          <div className="review-home"><b>{side}</b>{home.name}</div>
          <div className="review-price">
            <span>Weekly</span>
            <strong>{amount === null ? "Unknown" : pounds.format(amount / 100)}</strong>
          </div>
          <span className="review-meter" aria-hidden="true">
            {amount !== null && high !== null && high > 0 && <span className="review-track">
              <i style={{ width: amount / high * 100 + "%" }} />
            </span>}
          </span>
          {amount !== null && weeks !== null && <div className="review-price">
            <span>{weeks} {weeks === 1 ? "week" : "weeks"}</span>
            <strong>{pounds.format(total({ rent: amount / 100, bills: 0, weeks }))}</strong>
          </div>}
          {missingField && <button type="button" onClick={() => edit(`${missingField}-${index}`)}>
            Add {missingField === "rent" ? "weekly rent" : "contract weeks"}<span className="sr-only"> for {home.name}</span>
          </button>}
        </li>;
      })}
    </ul>
  </section>;
}

function defaultTitle(options: { name: string }[]) {
  return (options.map(option => option.name.trim()).join(" or ") + "?").slice(0, 160);
}

export function CreateComparison({ initial }: { initial?: LocalComparison }) {
  const { work } = useLibrary();
  const [revision, setRevision] = useState(0);
  if (!work.ready) return <p role="status">Loading your workspace…</p>;
  return <Builder key={initial ? revision : `${revision}-${work.guidedRevision}`} initial={initial} restart={() => setRevision(n => n + 1)} />;
}

function Builder({ initial, restart }: { initial?: LocalComparison; restart: () => void }) {
  const router = useRouter();
  const library = useLibrary();
  const { draft, setDraft, recover, setRecover, warning } = library.work;
  const [resume] = useState(initial ? null : draft);
  const finished = useRef(false);
  const [title, setTitle] = useState(resume?.title ?? (initial && initial.title !== defaultTitle(initial.options) ? initial.title : ""));
  const [destination, setDestination] = useState(resume?.destination ?? initial?.destination ?? "");
  const [options, setOptions] = useState<OptionInput[]>(() =>
    resume?.options ?? initial?.options.map(inputFromOption) ?? [{ ...emptyOption }, { ...emptyOption, key: 1 }]);
  const nextKey = useRef(Math.max(...options.map(option => option.key)) + 1);
  const added = useRef(false);
  useEffect(() => {
    if (added.current) {
      document.querySelector<HTMLInputElement>(".create-option:last-child input")?.focus();
      added.current = false;
    }
  }, [options.length]);
  const [linkPanels, setLinkPanels] = useState<Record<number, boolean>>({});
  const [describing, setDescribing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [reviewFrom, setReviewFrom] = useState(resume?.reviewFrom ?? 2);
  const [step, setStep] = useState(resume?.step ?? 0);
  const costTarget = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const [extracting, setExtracting] = useState(() => options.map(() => false));
  const busy = extracting.some(Boolean) || library.busy || !library.ready;

  useEffect(() => {
    if (step === 1 && costTarget.current) {
      const input = document.getElementById(costTarget.current);
      costTarget.current = undefined;
      if (input) {
        input.focus({ preventScroll: true });
        input.scrollIntoView({ block: "center" });
        return;
      }
    }
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  function goTo(next: number) {
    setError("");
    setStep(next);
  }
  const [extractMessages, setExtractMessages] = useState<Array<{ preview: boolean; text: string } | null>>(() => options.map(() => null));
  const [photoLinks, setPhotoLinks] = useState(() => resume?.photoLinks ?? options.map(() => ""));
  const [photoMessages, setPhotoMessages] = useState(() => options.map(() => ""));
  const listingUrls = useRef(options.map(option => option.listingUrl));
  const latestExtractRequest = useRef(options.map(() => 0));

  useEffect(() => {
    if (initial || finished.current) return;
    const started = step || title || destination || photoLinks.some(Boolean) || options.length > 2 ||
      options.some(o => o.name || o.area || o.listingUrl || o.images.length);
    setDraft(started ? { options, title, destination, step, reviewFrom, photoLinks } : null);
  }, [initial, options, title, destination, step, reviewFrom, photoLinks, setDraft]);

  function clearDraft() {
    if (!window.confirm("Discard this unfinished comparison and start again?")) return;
    finished.current = true;
    setDraft(null);
    setRecover(false);
    restart();
  }

  function addHouse() {
    const key = nextKey.current++;
    added.current = true;
    setOptions(current => [...current, { ...emptyOption, key }]);
    setExtracting(current => [...current, false]);
    setExtractMessages(current => [...current, null]);
    for (const set of [setPhotoLinks, setPhotoMessages]) set(current => [...current, ""]);
    listingUrls.current.push("");
    latestExtractRequest.current.push(0);
  }

  function removeHouse(index: number) {
    if (busy || options.length <= 2) return;
    const option = options[index];
    if ((option.name || option.listingUrl || option.images.length || option.originalSide || option.area) &&
        !window.confirm(`Remove ${option.name || "this house"} and its details from the comparison?`)) return;
    const keep = (_: unknown, i: number) => i !== index;
    setOptions(current => current.filter(keep));
    setExtracting(current => current.filter(keep));
    setExtractMessages(current => current.filter(keep));
    for (const set of [setPhotoLinks, setPhotoMessages]) set(current => current.filter(keep));
    listingUrls.current.splice(index, 1);
    latestExtractRequest.current.splice(index, 1);
    setError("");
  }

  function updateOption(index: number, field: keyof OptionInput, value: string) {
    if (field === "listingUrl") listingUrls.current[index] = value;
    setOptions((current) => {
      const next = [...current];
      next[index] = { ...current[index], [field]: value };
      next[index].reviewedByUser = false;
      if (field === "listingUrl") {
        next[index].sourceUrl = "";
        next[index].images = [];
      }
      return next;
    });
    if (field === "listingUrl") {
      setExtractMessages((current) => {
        const next = [...current];
        next[index] = null;
        return next;
      });
    }
  }

  function showLink(option: OptionInput) {
    return linkPanels[option.key] ?? Boolean(option.listingUrl);
  }

  function addPhoto(index: number) {
    const input = photoLinks[index].trim();
    let message = "";
    try {
      const url = new URL(input);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || input.length > 2_000) {
        throw new Error("Use a public http or https photo link.");
      }
      if (options[index].images.includes(url.href)) message = "This photo is already included.";
      else if (options[index].images.length >= 8) message = "Each place can have up to eight photos.";
      else {
        setOptions((current) => {
          const next = [...current];
          next[index] = { ...current[index] };
          next[index].images = [...next[index].images, url.href];
          next[index].reviewedByUser = false;
          return next;
        });
        setPhotoLinks((current) => {
          const next = [...current];
          next[index] = "";
          return next;
        });
        message = "Photo added. Check that the preview shows the right place.";
      }
    } catch (cause) {
      message = cause instanceof Error && cause.message.startsWith("Use a public")
        ? cause.message : "Enter a valid photo link starting with https:// or http://.";
    }
    setPhotoMessages((current) => {
      const next = [...current];
      next[index] = message;
      return next;
    });
  }

  async function extractFromLink(index: number, pastedUrl?: string) {
    const url = (pastedUrl ?? options[index].listingUrl).trim();
    if (!url) return;
    const requestId = ++latestExtractRequest.current[index];
    setExtracting(current => current.map((value, i) => i === index || value));
    setExtractMessages((current) => {
      const next = [...current];
      next[index] = null;
      return next;
    });
    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const result = await response.json();
      if (latestExtractRequest.current[index] !== requestId || listingUrls.current[index].trim() !== url) return;
      if (!response.ok && !(result.code === "ambiguous_extraction" && result.fields)) {
        setExtractMessages(current => current.map((message, i) => i === index ? { preview: false, text: result.error || "Preview unavailable. Enter details manually." } : message));
        return;
      }
      const foundFields = Object.entries(result.fields ?? {}).filter(([key, value]) =>
        key !== "images" && value !== undefined && value !== null && value !== "").length;
      const foundPhotos = Array.isArray(result.fields?.images) ? result.fields.images.length : 0;
      setOptions((current) => {
        if (current[index].listingUrl.trim() !== url) return current;
        const next = [...current];
        next[index] = {
          ...next[index],
          name: next[index].name.trim() || result.fields.name || "",
          area: next[index].area.trim() || result.fields.area || "",
          weeklyRent: next[index].weeklyRent || (result.fields.weeklyRent === undefined ? "" : String(result.fields.weeklyRent)),
          deposit: next[index].deposit || (result.fields.deposit === undefined ? "" : String(result.fields.deposit)),
          bills: next[index].bills === "unknown" ? result.fields.bills ?? "unknown" : next[index].bills,
          internet: next[index].internet === "unknown" ? result.fields.internet ?? "unknown" : next[index].internet,
          roomType: next[index].roomType.trim() || result.fields.roomType || "",
          contractWeeks: next[index].contractWeeks || (result.fields.contractWeeks === undefined ? "" : String(result.fields.contractWeeks)),
          sourceUrl: result.sourceUrl,
          images: [...new Set([...next[index].images, ...(Array.isArray(result.fields.images) ? result.fields.images : [])])].slice(0, 8),
          reviewedByUser: false,
        };
        return next;
      });
      setExtractMessages((current) => {
        const next = [...current];
        let text = foundFields
          ? `${foundFields} detail${foundFields === 1 ? "" : "s"} and ${foundPhotos} photo${foundPhotos === 1 ? "" : "s"} found. Empty fields were filled and your existing entries were kept. Check every field before saving.`
          : foundPhotos
            ? `${foundPhotos} photo${foundPhotos === 1 ? "" : "s"} found, but no place details. Enter the facts manually before saving.`
            : "No usable details or photos were found on this page. Enter them manually before saving.";
        const price = result.price;
        if (price) {
          const basis = price.basis === "property" ? "for the whole property" : price.basis === "room" ? "per room" :
            price.basis === "person" ? "per person" : "(pricing basis unspecified)";
          const candidate = price.period === "monthly" || price.basis === "property";
          text = `Listing shows £${price.amount} ${price.period} ${basis}. ${candidate ? "Weekly rent was left unchanged. " : ""}Existing entries were kept. Check every field before saving.`;
        }
        if (result.code === "ambiguous_extraction") text = result.error;
        next[index] = { preview: true, text: text + " Imported details are unverified." };
        return next;
      });
    } catch {
      if (latestExtractRequest.current[index] !== requestId || listingUrls.current[index].trim() !== url) return;
      setExtractMessages((current) => {
        const next = [...current];
        next[index] = { preview: false, text: "The listing could not be previewed. You can enter details manually." };
        return next;
      });
    } finally {
      if (latestExtractRequest.current[index] === requestId) setExtracting(current => current.map((value, i) => i !== index && value));
    }
  }

  const chosenIndex = initial?.decision
    ? options.findIndex(option => option.originalSide === initial.decision?.side) : -1;
  const preview = {
    title: title.trim() || defaultTitle(options),
    destination: destination.trim(),
    options: options.map(toOption),
  };

  const { pendingListing } = useAccount();
  useEffect(() => {
    if (initial || !pendingListing.current) return;
    const url = pendingListing.current;
    pendingListing.current = "";
    // A link pasted elsewhere must never overwrite an existing home.
    const index = options.findIndex((o, i) => !photoLinks[i] && !o.images.length &&
      Object.keys(emptyOption).every(key => key === "key" || key === "images" ||
        o[key as keyof OptionInput] === emptyOption[key as keyof OptionInput]));
    if (index < 0) addHouse();
    const target = index < 0 ? options.length : index;
    setStep(0);
    updateOption(target, "listingUrl", url);
    void extractFromLink(target, url);
  }, [initial, pendingListing]);

  const canSkipJourney = !destination && options.every(o =>
    !o.commuteMinutes && !o.pros && !o.concerns && o.commuteMode === "unknown"
  );

  const canReviewEarly = !initial && canSkipJourney && options.every(home =>
    !home.weeklyRent && !home.contractWeeks && !home.deposit && home.bills === "unknown" &&
    home.internet === "unknown" && !home.roomType);
  const named = options.filter(home => home.name.trim()).length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 0 && options.some(option => !option.name.trim())) {
      setError("Enter a name for each place.");
      return;
    }
    if (step === 0 && photoLinks.some(link => link.trim())) {
      setError("Add the pending photo or clear its link to continue.");
      return;
    }
    const directReview = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "review" &&
      ((step === 0 && canReviewEarly) || (step === 1 && canSkipJourney));
    if (step === 2 && options.some((option) => option.commuteMinutes !== "") && !destination.trim()) {
      setError("Add the journey destination so the travel times have a clear reference point.");
      return;
    }
    if (step < steps.length - 1) {
      if (directReview || step === 2) setReviewFrom(step);
      goTo(directReview ? 3 : step + 1);
      return;
    }
    const comparison = {
      ...preview,
      id: initial?.id ?? crypto.randomUUID(),
      origin: "user_private" as const,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
      decision: initial?.decision && chosenIndex >= 0 ? { ...initial.decision, side: optionSide(chosenIndex) } : undefined,
    };
    try {
      await library.save(comparison);
      if (!initial) {
        finished.current = true;
        setDraft(null);
        setRecover(false);
      }
      router.push(`/my-comparisons/${comparison.id}`);
    } catch {
      setError("Couldn’t save this comparison. Check your connection and try again.");
    }
  }

  return (
    <div className="landing cw-builder">
      <section className="cw-wrap builder-heading">
          <Image src={`/landing/${stepPhotos[step]}.webp`} alt="" fill sizes="(max-width:1100px) 92vw, 1088px" />
          <div>
            <p className="cw-kicker">{initial ? "Edit comparison" : "New comparison"} · Step {step + 1} of {steps.length}</p>
            <h1 ref={heading} tabIndex={-1}>{steps[step][1]}</h1>
            <p>{steps[step][2]}</p>
          </div>
      </section>
      <div className="build-track">
          <ol className="build-progress" aria-label="Comparison steps">
            {steps.map(([name], index) => <li key={name}>
              <button type="button" aria-current={step === index ? "step" : undefined}
                disabled={index >= step} onClick={() => goTo(index)}>
                <span data-skipped={step === 3 && index > reviewFrom && index < step}>
                  {step === 3 && index > reviewFrom && index < step
                    ? <><i aria-hidden="true">–</i><i className="sr-only">Skipped </i></>
                    : index < step ? "✓" : index + 1}
                </span>{name}
              </button>
            </li>)}
          </ol>
      </div>
      <section className="cw-wrap build-body">
      <div className="build-meta">
        <h2 className="sr-only" aria-live="polite">{options.length} houses</h2>
        <span>{initial ? "Save changes when you finish." : draft ? "Draft in this tab" : "New draft"}</span>
      {!initial && <details className="draft-settings">
        <summary>{recover && !warning ? "Refresh recovery on" : "Draft settings"}</summary>
        <label><input type="checkbox" checked={recover} onChange={event => setRecover(event.target.checked)} />
          Store this unfinished comparison, including links and notes, in this browser tab until I finish or discard it.
        </label>
        <p>Avoid this on shared devices. Turn it off to clear the browser copy.</p>
        {draft && <button type="button" disabled={busy} onClick={clearDraft}>Discard draft</button>}
      </details>}
      </div>
      {!initial && warning && <p role="alert">{warning}</p>}
      {!initial && <p className="guest-limit">{library.signedIn ? "Finish to save to your account." :
        "Guest comparisons disappear on refresh. Sign in before starting to save or export."}</p>}
      <form autoComplete="off" className="create-form" onSubmit={submit}>
        {step === 2 && <label className="create-title">Journey destination{options.some(o => o.commuteMinutes !== "") ? " (required for travel times)" : " (optional)"}
          <input value={destination} onChange={(event) => {
            setDestination(event.target.value);
            setOptions((current) => current.map(item => ({ ...item, reviewedByUser: false })));
          }} maxLength={100} placeholder="e.g. your workplace or station" />
        </label>}
        {step === 3 && <>
          <ReviewSummary homes={preview.options} edit={target => { costTarget.current = target; goTo(1); }} />
          <div className="review-table">
            {options.length > 2 && <p>Scroll sideways to see more homes.</p>}
            <ComparisonTable comparison={preview} />
          </div>
          <div className="review-progress">
            <h2>Home checks</h2>
            <span role="status">{options.filter(option => option.reviewedByUser).length} of {options.length} checked · Optional</span>
          </div>
        </>}
        {step === 0 && <div className="place-count" role="status">
          <strong>{named} of {options.length} homes named</strong>
          <progress aria-label="Homes named" max={options.length} value={named} />
        </div>}
        <div className="create-options">
          {options.map((option, index) => (
            <fieldset key={option.key} className="create-option">
              <legend className="sr-only">House {optionSide(index)}</legend>
              <div className="build-house" data-entry={step === 0}>
                {step === 0 && <svg aria-hidden="true" width="46" height="40" viewBox="0 0 46 40">
                  <path d="M4 19 22 4l18 15v17H4Z" fill="currentColor" />
                  <path d="M2 19 22 2l20 17" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round"/>
                  <path d="M11 36V22h9v14M26 21h8v8h-8z" fill="white"/>
                  {option.name.trim() && <><circle cx="37" cy="30" r="9" fill="#117b58"/>
                    <path d="m33 30 3 3 5-6" stroke="white" strokeWidth="2" fill="none"/></>}
                </svg>}
                <span aria-hidden="true">{optionSide(index)}</span>
                <h3>{step === 0 ? <label htmlFor={`home-name-${option.key}`}>Home {optionSide(index)} name</label> : option.name}</h3>
                {step === 0 && options.length > 2 && <button type="button" disabled={busy}
                  onClick={() => removeHouse(index)} aria-label={`Remove house ${optionSide(index)}`}>Remove</button>}
              </div>
              {step === 0 && <>
              <div className="entry-methods" role="group" aria-label={`How to add home ${optionSide(index)}`}>
                <button type="button" aria-pressed={!showLink(option)}
                  onClick={() => {
                    setLinkPanels(current => ({ ...current, [option.key]: false }));
                    document.getElementById(`home-name-${option.key}`)?.focus();
                  }}>
                  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg>
                  Manual
                </button>
                <button type="button" aria-pressed={showLink(option)} aria-controls={`listing-${option.key}`}
                  onClick={() => setLinkPanels(current => ({ ...current, [option.key]: true }))}>
                  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 1 0-7l2-2a5 5 0 0 1 7 7l-2 2M14 11a5 5 0 0 1 0 7l-2 2a5 5 0 0 1-7-7l2-2"/></svg>
                  Listing link
                </button>
                {(!option.name || !option.weeklyRent || !option.contractWeeks || !option.deposit) &&
                  <button type="button" disabled={busy} aria-label="Describe with Kriby"
                    aria-haspopup="dialog" onClick={() => setDescribing(index)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4ZM19 2v6m-3-3h6"/></svg>
                    Kriby
                  </button>}
              </div>
              <div id={`listing-${option.key}`} className="listing-extract" hidden={!showLink(option)}>
                  <label>Paste a listing link<input type="text" inputMode="url" maxLength={2000} value={option.listingUrl} onChange={(event) => updateOption(index, "listingUrl", event.target.value)} onPaste={(event) => {
                    const pasted = event.clipboardData.getData("text").trim();
                    if (!usableListingUrl(pasted)) return;
                    event.preventDefault();
                    updateOption(index, "listingUrl", pasted);
                    void extractFromLink(index, pasted);
                  }} placeholder="https://example.com/listing" /></label>
                  <button type="button" disabled={!option.listingUrl.trim() || extracting[index]} onClick={() => extractFromLink(index)}>
                    {extracting[index] ? "Reading listing…" : "Extract details"}
                  </button>
              </div>
              {extracting[index] && <progress className="listing-progress" aria-label="Reading listing" />}
              {extractMessages[index] && (
                <section className="listing-preview" aria-label="Listing import">
                  <p className="entry-result" role="status">{extractMessages[index].text}</p>
                  {extractMessages[index].preview && <>
                    <strong>{option.name.trim() || "Name missing"}</strong>
                    <dl>
                      {[
                        ["Area", option.area.trim()],
                        ["Weekly rent", option.weeklyRent && `£${option.weeklyRent}`],
                        ["Contract", option.contractWeeks && `${option.contractWeeks} weeks`],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value || <mark>Missing</mark>}</dd>
                        </div>
                      ))}
                    </dl>
                  </>}
                </section>
              )}
              {!showLink(option) && option.listingUrl && <small>Listing link retained</small>}
              <input id={`home-name-${option.key}`} value={option.name} onChange={(event) => updateOption(index, "name", event.target.value)} maxLength={100} required placeholder="Accommodation name" />
              <details className="build-photos" open={!!(option.area || photoLinks[index] || option.images.length) || undefined}>
                <summary>Area and photos</summary>
                <label>Area<input value={option.area} onChange={(event) => updateOption(index, "area", event.target.value)} maxLength={100} placeholder="Neighbourhood, town or city" /></label>

                <div className="photo-link-entry">
                  <label>Photo URL<input type="url" value={photoLinks[index]} onChange={(event) => setPhotoLinks((current) => {
                    const next = [...current];
                    next[index] = event.target.value;
                    return next;
                  })} placeholder="https://example.com/room.jpg" /></label>
                  <button type="button" onClick={() => addPhoto(index)} disabled={!photoLinks[index].trim() || option.images.length >= 8}>Add photo</button>
                  {photoMessages[index] && <p role="status">{photoMessages[index]}</p>}
                </div>
                {option.images.length > 0 && <div className="extracted-images" aria-label={`Option ${optionSide(index)} listing photos`}>
                  {option.images.map((image) => <div className="extracted-image" key={image}>
                    {/* Listing images come from the external website and may not be available later. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image} alt="Listing preview" loading="lazy" referrerPolicy="no-referrer" />
                    <button type="button" aria-label="Remove photo" onClick={() => setOptions((current) => {
                      const next = [...current];
                      next[index] = { ...current[index] };
                      next[index].images = next[index].images.filter((item) => item !== image);
                      next[index].reviewedByUser = false;
                      return next;
                    })}>Remove</button>
                  </div>)}
                </div>}
              </details>
              </>}
              {step === 1 && <>
              <WeeklyRent id={`rent-${index}`} value={option.weeklyRent} change={value => updateOption(index, "weeklyRent", value)} />
              <label>Contract length (weeks)<input id={`weeks-${index}`} type="number" inputMode="numeric" min="1" max="104" step="1" value={option.contractWeeks} onChange={(event) => updateOption(index, "contractWeeks", event.target.value)} placeholder="Not provided" /></label>
              <div className="build-choices" role="group" aria-label="Contract shortcuts">
                {["44", "51", "52"].map(weeks => <button key={weeks} type="button"
                  aria-pressed={option.contractWeeks === weeks}
                  onClick={() => updateOption(index, "contractWeeks", option.contractWeeks === weeks ? "" : weeks)}>
                  {weeks} weeks
                </button>)}
              </div>
              <RentSummary {...option} />
              <details className="build-photos" open={!!(option.deposit || option.bills !== "unknown") || undefined}>
                <summary>Deposit and bills</summary>
                <label>Deposit (£)<input type="number" inputMode="decimal" min="0" step="0.01" value={option.deposit} onChange={(event) => updateOption(index, "deposit", event.target.value)} placeholder="Not provided" /></label>
                <div role="group" aria-label="Bills included in rent">
                  <p>Bills included?</p>
                  <div className="build-choices build-modes">
                    {Object.entries({ included: "All", partial: "Some", excluded: "None", unknown: "Not sure" }).map(([value, label]) =>
                      <button type="button" key={value} aria-pressed={option.bills === value}
                        onClick={() => updateOption(index, "bills", value)}>{label}</button>)}
                  </div>
                </div>
              </details>
              <details className="build-photos" open={!!(option.internet !== "unknown" || option.roomType) || undefined}>
                <summary>Internet and room type</summary>
                <label>Internet
                  <select value={option.internet} onChange={(event) => updateOption(index, "internet", event.target.value)}>
                    <option value="unknown">Not provided</option>
                    <option value="included">Included</option>
                    <option value="available">Available at extra cost</option>
                    <option value="unavailable">Unavailable</option>
                  </select>
                </label>
                <label>Room type<input value={option.roomType} onChange={(event) => updateOption(index, "roomType", event.target.value)} maxLength={100} placeholder="Not provided" /></label>
              </details>
              </>}
              {step === 2 && <>
              <label>Journey time to destination (minutes)
                <input type="number" inputMode="numeric" min="0" max="240" step="1"
                  value={option.commuteMinutes} onChange={event => updateOption(index, "commuteMinutes", event.target.value)}
                  placeholder="e.g. 20" />
              </label>
              <div className="build-choices" role="group" aria-label="Journey time shortcuts">
                {["15", "30", "45"].map(minutes => <button key={minutes} type="button"
                  aria-pressed={option.commuteMinutes === minutes}
                  onClick={() => updateOption(index, "commuteMinutes", option.commuteMinutes === minutes ? "" : minutes)}>
                  {minutes} min
                </button>)}
              </div>
              <div className="build-choices build-modes" role="group" aria-label="Journey mode">
                {journeyModes.map(([mode, label]) => <button key={mode} type="button"
                  aria-pressed={option.commuteMode === mode}
                  onClick={() => updateOption(index, "commuteMode", option.commuteMode === mode ? "unknown" : mode)}>
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor"
                    strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path d={journeyIcons[mode]} />
                  </svg>
                  {label}
                </button>)}
              </div>
              <JourneySummary option={option} destination={destination} />
              <details className="build-photos" open={!!(option.pros || option.concerns) || undefined}>
                <summary>Viewing notes</summary>
                <label>What you like about this place<textarea rows={3} maxLength={600} value={option.pros} onChange={(event) => updateOption(index, "pros", event.target.value)} placeholder="e.g. Closer to work, good kitchen" /></label>
                <label>Concerns to check<textarea rows={3} maxLength={600} value={option.concerns} onChange={(event) => updateOption(index, "concerns", event.target.value)} placeholder="e.g. No deposit information yet" /></label>
              </details>
              </>}
              {step === 3 && <>
              <p className="review-internet">Internet · {{ unknown: "Unknown", included: "Included", available: "Extra cost", unavailable: "Unavailable" }[option.internet]}</p>
              {option.pros && <p>Likes · {option.pros}</p>}
              {option.concerns && <p>Concerns · {option.concerns}</p>}
              <label className="review-check"><input type="checkbox" checked={option.reviewedByUser} onChange={(event) => setOptions((current) => {
                const next = [...current];
                next[index] = { ...current[index] };
                next[index].reviewedByUser = event.target.checked;
                return next;
              })} /> I’ve checked these details</label>
              </>}
            </fieldset>
          ))}
        </div>
        {step === 0 && <button className="build-add" type="button" onClick={addHouse}>
          <span aria-hidden="true">＋</span> Add another house
        </button>}
        {step === 3 && <details className="build-photos review-title" open={!!title || undefined}>
          <summary>Customise your comparison question (optional)</summary>
          <label className="create-title">Comparison question
            <input value={title} onChange={event => setTitle(event.target.value)} maxLength={160}
              placeholder={defaultTitle(options)} />
          </label>
        </details>}
        {initial?.decision && chosenIndex < 0 && <p role="status">Saving will clear your choice and note because the chosen house was removed.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="step-actions">
          {step > 0 && <button type="button" onClick={() => goTo(step === 3 ? reviewFrom : step - 1)}>← Back</button>}
          <button className="cw-pill blue" type="submit" disabled={busy}>
            {busy ? library.busy ? "Saving…" : !library.ready ? "Waiting for library…" : "Reading listings…" : step < steps.length - 1 ? `Continue to ${steps[step + 1][0].toLowerCase()} →` : initial ? "Save changes" : "Create comparison"}
          </button>
          {step === 0 && canReviewEarly && <button className="skip-journey" type="submit" value="review" disabled={busy}>
            Review now without costs or journeys
          </button>}
          {step === 1 && canSkipJourney &&
            <button className="skip-journey" type="submit" value="review" disabled={busy}>Skip journey and go to review</button>}
        </div>
      </form>
      </section>
      {describing !== null && <DescribeOption option={options[describing]} side={optionSide(describing)}
        close={() => setDescribing(null)}
        apply={fields => {
          setOptions(current => current.map((item, i) => i === describing
            ? { ...item, ...fields, reviewedByUser: false } : item));
          setError("");
        }} />}
      <SiteFooter />
    </div>
  );
}
