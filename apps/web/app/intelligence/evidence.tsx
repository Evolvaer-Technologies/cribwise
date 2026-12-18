import { Drawer, type DrawerProps } from "./drawer";

export type Source = {
  name: string;
  type: "Listing" | "Community" | "Official" | "Personal" | "Other";
  url?: string;
};
type Verification = "Verified" | "Unverified" | "Disputed";
type Evidence = {
  source?: Source | null;
  verification?: Verification | null;
  confidence?: "Low" | "Medium" | "High" | null;
  freshness?: "Current" | "Stale" | null;
  checkedOn?: string | null;
};

function link(url?: string) {
  if (!url || !URL.canParse(url)) return;
  const parsed = new URL(url);
  if (parsed.protocol === "https:" && !parsed.username && !parsed.password) return parsed.href;
}

export function SourceReference({ source }: Pick<Evidence, "source">) {
  if (!source?.name.trim()) return <span>Source unknown</span>;
  const href = link(source.url);
  return <span>{source.type} · {href
    ? <a href={href} referrerPolicy="no-referrer">{source.name}</a>
    : source.name}</span>;
}

export function VerificationStatus({ verification }: Pick<Evidence, "verification">) {
  return <span>Verification · {verification ?? "Unknown"}</span>;
}

export function DataFreshness({ freshness, checkedOn }: Pick<Evidence, "freshness" | "checkedOn">) {
  return <span>Freshness · {freshness ?? "Unknown"}{checkedOn?.trim() && <> · Checked {checkedOn}</>}</span>;
}

export function EvidenceIndicator({ source, verification, confidence, ...age }: Evidence) {
  const present = !!source?.name.trim();
  return <div className="kw-stack kw-caption">
    <SourceReference source={source} />
    <VerificationStatus verification={present ? verification : null} />
    <span>Confidence · {present ? confidence ?? "Unknown" : "Unknown"}</span>
    <DataFreshness {...(present ? age : {})} />
  </div>;
}

export function EvidenceDrawer(props: DrawerProps) {
  return <Drawer {...props} />;
}

export function ConflictingEvidence({ claims }: {
  claims: readonly { source: Source; statement: string }[];
}) {
  return <div className="kw-stack">
    <strong>Conflicting evidence · Check before relying on these figures</strong>
    <ul>{claims.map(({ source, statement }, i) =>
      <li key={i}><SourceReference source={source} /> — {statement.trim() || "Unknown"}</li>)}</ul>
  </div>;
}

export function CommunityObservation({ observation, source }: {
  observation: string;
  source?: Source;
}) {
  return <div>
    <strong>Community observation · Personal experience</strong>
    <p>{observation.trim() || "Unknown"}</p>
    {source && <SourceReference source={source} />}
  </div>;
}
