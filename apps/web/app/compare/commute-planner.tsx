"use client";
import { useEffect, useMemo, useState } from "react";
import {
  estimateCommute,
  moneyFromDecimal,
  type CommutePlan,
  type CommuteJourney,
  type CommuteEstimate,
  type Money,
} from "@evolvaer/contracts";
import type { DestinationPreference } from "../../lib/housing-preferences";
import "./commute-planner.css";

type Home = { name: string; commuteMinutes?: number | null; commuteMode?: string };
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const passId = "00000000-0000-4000-8000-000000000607";
const source = "user_entered" as const;
const modes = {
  walk: "Walking",
  cycle: "Cycling",
  drive: "Driving",
  transit: "Public transport",
  mixed: "Walking and public transport",
  parkRide: "Driving and public transport",
};
type Mode = keyof typeof modes | "";
function leg(home?: Home) {
  const mode =
    home?.commuteMode && Object.hasOwn(modes, home.commuteMode) ? (home.commuteMode as Mode) : "";
  return {
    mode,
    minutes: String(home?.commuteMinutes ?? ""),
    transfers: "",
    fare: "",
    fuel: "",
    parking: "",
    toll: "",
    other: "",
    covered: false,
    times: days.map(() => ""),
    wait: "60",
  };
}
type Leg = ReturnType<typeof leg>;
const transit = (l: Leg) => ["transit", "mixed", "parkRide"].includes(l.mode);
const drive = (l: Leg) => ["drive", "parkRide"].includes(l.mode);
type Kind = CommutePlan["destinations"][number]["kind"];
function visit(homes: Home[], first = false, preference?: DestinationPreference) {
  return {
    kind: (preference?.kind ?? "work") as Kind,
    label: preference?.locationLabel ?? "",
    days: preference?.daysOfWeek ?? [1, 2, 3, 4, 5],
    start: preference?.arrivalBy ?? "09:00",
    end: preference?.departureAfter ?? "17:00",
    weeks: String(preference?.weeksPerYear ?? 52),
    routes: homes.map((h) => ({ outbound: leg(first ? h : undefined), return: leg() })),
  };
}
type Visit = ReturnType<typeof visit>;
function cash(value: string) {
  if (!value.trim()) return null;
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) throw Error();
  return moneyFromDecimal(value, "GBP", 2);
}
function journey(l: Leg): CommuteJourney {
  if (!l.mode) throw Error();
  const weekly: Record<string, string[]> = {};
  if (transit(l))
    l.times.forEach((raw, i) => {
      const text = raw.trim();
      if (text) weekly[String(i + 1)] = text === "-" ? [] : text.split(/[,\s]+/);
    });
  const covered = transit(l) && l.covered;
  const charges: NonNullable<CommuteJourney["charges"]> = [];
  if (transit(l) && !covered) charges.push({ kind: "fare", amount: cash(l.fare), source });
  if (drive(l)) charges.push({ kind: "fuel", amount: cash(l.fuel), source });
  for (const kind of ["parking", "toll", "other"] as const)
    if (l[kind]) charges.push({ kind, amount: cash(l[kind]), source });
  return {
    modes:
      l.mode === "mixed" ? ["walk", "transit"] : l.mode === "parkRide" ? ["drive", "transit"] : [l.mode],
    minutes: l.minutes ? Number(l.minutes) : null,
    transfers: transit(l) ? (l.transfers ? Number(l.transfers) : null) : 0,
    charges,
    passId: covered ? passId : undefined,
    timetable: transit(l) ? { weekly, source } : undefined,
    maxWaitMinutes: transit(l) && l.wait ? Number(l.wait) : 60,
  };
}
function LegFields({
  label,
  value: l,
  change,
  outbound,
}: {
  label: string;
  value: Leg;
  outbound?: Leg;
  change: (v: Leg) => void;
}) {
  function field(
    key: "fare" | "fuel" | "parking" | "toll" | "other" | "minutes" | "transfers" | "wait",
    title: string,
  ) {
    return (
      <label>
        {title}
        <input
          autoComplete="off"
          inputMode="decimal"
          value={l[key]}
          onChange={(e) => change({ ...l, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <fieldset className="kw-stack">
      <legend>{label}</legend>
      {outbound?.mode && outbound.minutes && !l.mode && !l.minutes && !l.parking && !l.toll && !l.other && (
        <button type="button" onClick={() => change({ ...l, mode: outbound.mode, minutes: outbound.minutes })}>
          Copy outbound mode and minutes
        </button>
      )}
      <div className="travel-modes" role="group" aria-label="Travel mode">
        {(Object.keys(modes) as (keyof typeof modes)[]).map(mode =>
          <button key={mode} type="button" aria-pressed={l.mode === mode}
            onClick={() => {
              if (mode !== l.mode) change({ ...leg(), mode, minutes: l.minutes });
            }}>
            <span><ModeIcons mode={mode} /></span>
            {modes[mode]}
          </button>
        )}
      </div>
      {l.mode && <button className="clear-mode" type="button"
        onClick={() => change({ ...leg(), minutes: l.minutes })}>Clear mode and charges</button>}
      {field("minutes", "Door-to-door minutes")}
      {transit(l) && (
        <>
          {field("transfers", "Transfers")}
          <label>
            <input
              type="checkbox"
              checked={l.covered}
              onChange={(e) => change({ ...l, covered: e.target.checked })}
            />{" "}
            Covered by monthly pass
          </label>
          {!l.covered && field("fare", "Single fare (£)")}
          <details className="travel-advanced">
            <summary>Departure times by day · {label === "Outbound" ? "Early arrival" : "Wait"} {l.wait ? l.wait + " min" : "unknown"}</summary>
            {field("wait", label === "Outbound" ? "Maximum early arrival (min)" : "Maximum wait (min)")}
            <p>
              Enter start times for the complete journey, such as 08:00, 08:30. Enter <code>-</code> for
              no service. Blank means unknown.
            </p>
            {days.map((name, i) => (
              <label key={name}>
                {name}
                <input
                  value={l.times[i]}
                  autoComplete="off"
                  onChange={(e) =>
                    change({ ...l, times: l.times.map((t, j) => (i === j ? e.target.value : t)) })
                  }
                />
              </label>
            ))}
          </details>
        </>
      )}
      {drive(l) && field("fuel", "Fuel (£)")}
      <details className="travel-advanced">
        <summary>Optional charges per journey</summary>
        {field("parking", "Parking (£)")}
        {field("toll", "Tolls (£)")}
        {field("other", "Other (£)")}
      </details>
    </fieldset>
  );
}
const pounds = (m: Money | null) =>
  m
    ? new Intl.NumberFormat("en-GB", { style: "currency", currency: m.currency }).format(
        m.minorUnits / 100,
      )
    : "Unknown";
const transportIcons = {
  walk: "M15 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M5 13l2-4 5-1 4 5h4M12 8l-2 7 5 3v4M10 15l-5 7",
  cycle: "M9 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0M23 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0M5 16l4-8h7l-5 8H5M11 16 7 5H5m14 11L15 4h3",
  drive: "M3 17v-6l3-7h12l3 7v6H3Zm0-6h18M5 17v3m14-3v3M7 14h1m8 0h1",
  transit: "M5 18V5q0-3 7-3t7 3v13H5ZM5 11h14M9 15h.1m5.9 0h.1M8 18l-2 4m10-4 2 4",
};

function ModeIcons({ mode }: { mode: Mode }) {
  const icons = mode === "mixed" ? ["walk", "transit"] as const
    : mode === "parkRide" ? ["drive", "transit"] as const : mode ? [mode] : [];
  return <>{icons.map(icon => <svg key={icon} aria-hidden="true" viewBox="0 0 24 24"
    width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={transportIcons[icon]} />
  </svg>)}</>;
}

function RoutePreview({ route, start, end }: Pick<Visit, "start" | "end"> & { route: Visit["routes"][number] }) {
  return <div className="commute-route" aria-label="Journey preview" role="group">
    {(["outbound", "return"] as const).map(direction => {
      const { mode, minutes } = route[direction];
      return <div key={direction}>
        <span className="leg-heading">{direction === "outbound" ? "Outbound →" : "← Return"}</span>
        <span className="leg-target">{direction === "outbound" ? `Arrive by ${start || "—"}`
          : `Leave from ${end || "—"}${start && end && end < start ? " (+1 day)" : ""}`}</span>
        <strong><ModeIcons mode={mode} />{minutes && /^\d+$/.test(minutes) ? minutes + " min" : "—"}</strong>
        <small>{mode ? modes[mode] : "Choose mode"}</small>
      </div>;
    })}
  </div>;
}

function project(visits: Visit[], index: number, pass: string): CommuteEstimate | null {
  try {
    if (visits.some((v) => !v.weeks)) return null;
    // Weekly patterns only. A fixed Monday keeps the projection independent of the browser clock.
    return estimateCommute({
      weekOf: "2026-01-05",
      currency: "GBP",
      destinations: visits.map((v) => ({
        kind: v.kind,
        days: v.days,
        start: v.start,
        end: v.end,
        weeksPerYear: Number(v.weeks),
        outbound: journey(Number(v.weeks) ? v.routes[index].outbound : { ...leg(), mode: "walk" }),
        return: journey(Number(v.weeks) ? v.routes[index].return : { ...leg(), mode: "walk" }),
      })),
      recurring: pass ? [{ kind: "pass", id: passId, period: "month", amount: cash(pass), source }] : [],
    });
  } catch {
    return null;
  }
}

const measures = ["Monthly cost", "Annual cost", "Weekly time", "Annual time"] as const;

function CommuteChart({ homes, estimates, visits }: { visits: Visit[]; homes: Home[]; estimates: (CommuteEstimate | null)[] }) {
  const [measure, setMeasure] = useState<typeof measures[number]>("Monthly cost");
  const weekly = measure === "Weekly time";
  const time = weekly || measure === "Annual time";
  const values = estimates.map(result => {
    if (!result || result.availability !== "available") return null;
    if (time) {
      const minutes = result.annualTravelMinutes;
      return weekly && minutes !== null ? Math.round(minutes / 52) : minutes;
    }
    return (measure === "Monthly cost" ? result.monthly : result.annual)?.minorUnits ?? null;
  });
  const known = values.filter((value): value is number => value !== null);
  const max = Math.max(0, ...known);
  const min = known.length > 1 ? Math.min(...known) : null;
  const display = (value: number) => time
    ? Math.floor(value / 60) + "h " + value % 60 + "m"
    : pounds({ currency: "GBP", minorUnits: value });
  return <section className="commute-chart" aria-label="Travel comparison">
    <h3>Estimated travel</h3>
    <p>Estimates from your entries. Check actual services before deciding.</p>
    {known.length < homes.length && <p>{known.length} of {homes.length} homes with estimates for this view.</p>}
    <div role="group" aria-label="Travel measure">
      {measures.map(label => <button type="button" key={label} aria-pressed={measure === label}
        onClick={() => setMeasure(label)}>{label}</button>)}
    </div>
    {weekly && <p>Weekly average over 52 weeks, rounded to the nearest minute. Waiting time is separate.</p>}
    <ul aria-live="polite">
      {homes.map((home, i) => {
        const value = values[i];
        const status = estimates[i]?.availability;
        const difference = min !== null && value !== null ? value - min : null;
        return <li key={i} data-best={difference === 0 && max !== min}>
          <span>{home.name}</span>
          <strong>{value === null ? (status === "unavailable" ? "Unavailable" : "Unknown")
            : display(value)}</strong>
          {value !== null && max > 0 && <span aria-hidden="true" className="commute-track">
            <i style={{ width: value / max * 100 + "%" }} />
          </span>}
          {weekly && value !== null && visits.map((visit, destination) => {
            const route = visit.routes[i];
            if (!Number(visit.weeks) || !route.outbound.mode || !route.return.mode) return null;
            return <div key={destination} className="commute-legs">
              <b>{visits.length > 1 && `Destination ${destination + 1} · `}{visit.days.length} {visit.days.length === 1 ? "day" : "days"}/week · {visit.weeks} weeks</b>
              {(["outbound", "return"] as const).map(direction => {
                const leg = route[direction];
                return leg.mode && <span key={direction}>
                  <ModeIcons mode={leg.mode} />
                  <span>{direction === "outbound" ? "Out" : "Back"} · {modes[leg.mode]}</span>
                  <b>{leg.minutes} min</b>
                </span>;
              })}
            </div>;
          })}
          {difference !== null && <small>
            {min === max ? "Same estimate" : difference === 0
              ? time ? "Least travel time" : "Lowest cost"
              : `+${display(difference)} vs ${time ? "shortest" : "lowest"}`}
          </small>}
        </li>;
      })}
    </ul>
  </section>;
}

function Result({ visits, index, name, result, onEstimate }: {
  visits: Visit[];
  index: number;
  name: string;
  result: CommuteEstimate | null;
  onEstimate?: (index: number, result: CommuteEstimate | null) => void;
}) {
  useEffect(() => {
    onEstimate?.(index, result);
    return () => onEstimate?.(index, null);
  }, [index, result, onEstimate]);
  if (visits.some(v => Number(v.weeks) && (!v.routes[index].outbound.mode || !v.routes[index].return.mode)))
    return <p>{name} · Choose travel modes for both journeys to see an estimate.</p>;
  if (!result) return <p>{name} · Check days, times, travel modes, costs and pass details.</p>;
  return (
    <div className="kw-stack">
      <strong>
        {name} · {result.availability}
      </strong>
      <p>
        Monthly {pounds(result.monthly)} · Annual {pounds(result.annual)}
      </p>
      <p>
        Annual travel{" "}
        {result.annualTravelMinutes === null ? "unknown" : result.annualTravelMinutes + " min"} ·
        Transfers {result.annualTransfers ?? "unknown"} · Early arrival and waiting{" "}
        {result.annualWaitingMinutes === null ? "unknown" : result.annualWaitingMinutes + " min"}
      </p>
      {result.trips
        .filter((t) => t.status !== "available")
        .map((t) => (
          <p key={[t.destinationIndex, t.occurrence, t.direction].join("-")}>
            Destination {t.destinationIndex + 1} ·{" "}
            {days[visits[t.destinationIndex].days[t.occurrence - 1] - 1]} shift · {t.direction}
            {t.overnight && t.direction === "return" ? " next day" : ""} · {t.status}
          </p>
        ))}
      {result.uncertainty.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </div>
  );
}
function Planner({
  homes,
  destinations,
  onEstimate,
}: {
  homes: Home[];
  destinations: DestinationPreference[];
  onEstimate?: (index: number, result: CommuteEstimate | null) => void;
}) {
  const [visits, setVisits] = useState(() => destinations.length
    ? destinations.map((destination, index) => visit(homes, index === 0, destination))
    : [visit(homes, true)]);
  const [passes, setPasses] = useState(() => homes.map(() => ""));
  const [index, setIndex] = useState(0);
  const estimates = useMemo(() => passes.map((pass, i) => project(visits, i, pass)), [visits, passes]);
  function update(i: number, patch: Partial<Visit>) {
    setVisits(visits.map((v, j) => (i === j ? { ...v, ...patch } : v)));
  }
  return (
    <div className="kw-stack">
      <p>
        Enter both journeys. Closing the planner clears your private entries.
      </p>
      <label>
        Editing journeys for
        <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {homes.map((h, i) => (
            <option key={i} value={i}>
              {h.name}
            </option>
          ))}
        </select>
      </label>
      {visits.map((v, i) => (
        <fieldset className="kw-stack" key={i}>
          <legend>Destination {i + 1}{v.label ? ` · ${v.label}` : ""}</legend>
          <details className="travel-schedule">
            <summary>
              Edit schedule · {v.kind} · {v.days.length === 5 && v.days.every((day, d) => day === d + 1)
                ? "Mon–Fri"
                : v.days.map(day => days[day - 1].slice(0, 3)).join(", ") || "Choose days"}
              {" · "}{v.start || "?"}–{v.end || "?"}{v.end && v.end < v.start ? " (+1 day)" : ""}
              {" · "}{v.weeks || "?"} weeks/year
            </summary>
            <p>This schedule applies to all homes. An earlier finish time means the next day.</p>
            <div className="kw-grid">
              <label>
                Destination type
                <select value={v.kind} onChange={(e) => update(i, { kind: e.target.value as Kind })}>
                  <option value="work">Workplace</option>
                  <option value="school">School</option>
                  <option value="university">University</option>
                  <option value="other">Other regular destination</option>
                </select>
              </label>
              <label>
                Travel weeks per year
                <input
                  type="number"
                  min="0"
                  max="52"
                  value={v.weeks}
                  onChange={(e) => update(i, { weeks: e.target.value })}
                />
              </label>
              <label>
                Arrive by
                <input
                  type="time"
                  value={v.start}
                  onChange={(e) => update(i, { start: e.target.value })}
                />
              </label>
              <label>
                Leave from
                <input type="time" value={v.end} onChange={(e) => update(i, { end: e.target.value })} />
              </label>
            </div>
            <div className="kw-days" role="group" aria-label="Travel days">
              {days.map((name, d) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    aria-label={name}
                    checked={v.days.includes(d + 1)}
                    onChange={(e) =>
                      update(i, {
                        days: e.target.checked
                          ? [...v.days, d + 1].sort()
                          : v.days.filter((day) => day !== d + 1),
                      })
                    }
                  />
                  {name.slice(0, 3)}
                </label>
              ))}
            </div>
          </details>
          <RoutePreview route={v.routes[index]} start={v.start} end={v.end} />
          <div className="kw-grid">
            {(["outbound", "return"] as const).map((dir) => (
              <LegFields
                key={dir}
                label={dir === "outbound" ? "Outbound" : "Return"}
                outbound={dir === "return" ? v.routes[index].outbound : undefined}
                value={v.routes[index][dir]}
                change={(l) =>
                  update(i, {
                    routes: v.routes.map((route, j) => (index === j ? { ...route, [dir]: l } : route)),
                  })
                }
              />
            ))}
          </div>
          {visits.length > 1 && (
            <button type="button" onClick={() => setVisits(visits.filter((_, j) => i !== j))}>
              Remove destination {i + 1}
            </button>
          )}
        </fieldset>
      ))}
      <label>
        Monthly travel pass (£, optional)
        <input
          autoComplete="off"
          inputMode="decimal"
          value={passes[index]}
          onChange={(e) => setPasses(passes.map((p, i) => (i === index ? e.target.value : p)))}
        />
      </label>
      <button type="button" onClick={() => setVisits([...visits, visit(homes)])}>
        Add destination
      </button>
      <p>
        One return trip per selected day, including connections. Estimates assume weekly service, year-round passes and only the charges you enter.
      </p>
      <CommuteChart homes={homes} estimates={estimates} visits={visits} />
      <div className="kw-grid" aria-live="polite">
        {homes.map((h, i) => (
          <Result key={i} name={h.name} visits={visits} index={i} result={estimates[i]} onEstimate={onEstimate} />
        ))}
      </div>
    </div>
  );
}
export function CommutePlanner({
  homes,
  destinations = [],
  onEstimate,
}: {
  homes: Home[];
  destinations?: DestinationPreference[];
  onEstimate?: (index: number, result: CommuteEstimate | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="kw-panel kw-commute" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Compare commuting costs</summary>
      {open && homes.length > 0 && <Planner homes={homes} destinations={destinations}
        onEstimate={onEstimate}
        key={JSON.stringify([homes, destinations])} />}
    </details>
  );
}
