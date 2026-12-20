import { InterfaceState } from "./state";
import type { ReactNode } from "react";
import { Heading, type Level } from "./heading";
import "./insights.css";

const tones = {
  information: "Information",
  financial: "Cost insight",
  explanation: "Explanation",
  caution: "Caution",
};

type Block = { title: string; children: ReactNode; level?: Level };
type Tone = { tone?: keyof typeof tones };

export function IntelligenceSection({ title, children, level = 2 }: Block) {
  return <section className="kw-stack">
    <Heading level={level}>{title}</Heading>
    <div className="kw-grid">{children}</div>
  </section>;
}

export function IntelligenceCard({ title, children, level = 3, tone = "information" }: Block & Tone) {
  return <article className="kw-stack kw-panel" data-tone={tone}>
    <span className="kw-label">{tones[tone]}</span>
    <Heading level={level}>{title}</Heading>
    {children}
  </article>;
}

export function IntelligenceSummary({ children }: { children: ReactNode }) {
  return <p className="kw-summary">{children}</p>;
}

export function InsightItem({ children, tone = "information" }: Tone & { children: ReactNode }) {
  return <div data-tone={tone}>
    <strong className="kw-label">{tones[tone]}</strong>
    {children}
  </div>;
}

export function IntelligenceMetric({ label, value }: { label: string; value?: string | number | null }) {
  const known = typeof value === "number" ? Number.isFinite(value) : value?.trim();
  return <dl>
    <dt className="kw-caption">{label}</dt>
    <dd className="kw-number kw-value">{known ? value : "Unknown"}</dd>
  </dl>;
}

export function IntelligenceLoadingState({ label = "Gathering insights" }: { label?: string }) {
  return <InterfaceState state="loading" message={label} />;
}
