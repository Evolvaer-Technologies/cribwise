import type { ReactNode } from "react";
import { Drawer, type DrawerProps } from "./drawer";
import { SourceReference, type Source } from "./evidence";

export function ExplanationDrawer({ sources = [], children, ...props }: DrawerProps & {
  sources?: readonly Source[];
}) {
  return <Drawer {...props}>
    {children}
    {sources.length > 0 && <div>
      <strong>Sources</strong>
      <ul>{sources.map((source, i) => <li key={i}><SourceReference source={source} /></li>)}</ul>
    </div>}
  </Drawer>;
}

export function ExplainThis({ topic, summary, details, sources }: {
  topic: string; summary: string; details?: ReactNode; sources?: readonly Source[];
}) {
  return <div className="kw-stack">
    <p>{summary}</p>
    {(details || !!sources?.length) && <ExplanationDrawer title={topic}
      trigger={`Explain ${topic}`} sources={sources}>{details ?? summary}</ExplanationDrawer>}
  </div>;
}

export function ContextualHelp({ label, children }: { label: string; children: ReactNode }) {
  return <details className="kw-help"><summary>{label}</summary>{children}</details>;
}

export function TerminologyDefinition({ term, definition }: { term: string; definition: string }) {
  return <dl><dt><strong>{term}</strong></dt><dd>{definition}</dd></dl>;
}

export function RecommendedQuestions({ questions }: { questions: readonly string[] }) {
  if (!questions.length) return null;
  return <div>
    <strong>Questions to ask</strong>
    <ul className="kw-questions">{questions.map((question, i) => <li key={i}>{question}</li>)}</ul>
  </div>;
}
