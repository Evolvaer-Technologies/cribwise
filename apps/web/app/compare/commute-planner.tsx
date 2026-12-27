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
      <label>
        Travel mode
        <select
          value={l.mode}
          onChange={(e) => change({ ...leg(), mode: e.target.value as Mode, minutes: l.minutes })}
        >
          <option value="">Choose a mode</option>
          {Object.entries(modes).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </label>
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
          {field("wait", label === "Outbound" ? "Maximum early arrival (min)" : "Maximum wait (min)")}
          <details>
            <summary>Departure times by day</summary>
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
      <details>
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
function Result({
  visits,
  pass,
  index,
  name,
  onEstimate,
}: {
  visits: Visit[];
  pass: string;
  index: number;
  name: string;
  onEstimate?: (index: number, result: CommuteEstimate | null) => void;
}) {
  const result = useMemo(() => {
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
  }, [visits, index, pass]);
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
  function update(i: number, patch: Partial<Visit>) {
    setVisits(visits.map((v, j) => (i === j ? { ...v, ...patch } : v)));
  }
  return (
    <div className="kw-stack">
      <p>
        Choose a home, check your schedule and enter both journeys. Closing this planner clears your private entries.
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
            <div className="kw-days">
              {days.map((name, d) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={v.days.includes(d + 1)}
                    onChange={(e) =>
                      update(i, {
                        days: e.target.checked
                          ? [...v.days, d + 1].sort()
                          : v.days.filter((day) => day !== d + 1),
                      })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          </details>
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
        Each day includes one return trip. Times include connections. Results assume repeated weekly
        service and year-round passes. Only entered charges are included. Check actual timetables,
        especially at night.
      </p>
      <div className="kw-grid" aria-live="polite">
        {homes.map((h, i) => (
          <Result key={i} name={h.name} visits={visits} index={i} pass={passes[i]} onEstimate={onEstimate} />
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
