import type { ReactNode } from "react";

const states = {
  loading: "Loading…",
  empty: "No results yet",
  error: "Couldn’t load this information",
  unavailable: "Information unavailable",
  partial: "Some details are missing",
  stale: "This information may be out of date",
};

type State = keyof typeof states;
type Props = {
  state: State;
  message?: string;
  action?: ReactNode;
  children?: ReactNode;
};

export function InterfaceState({ state, message, action, children }: Props) {
  return <div className="kw-panel kw-stack">
    <div role={state === "error" ? "alert" : "status"}>
      <strong>{states[state]}</strong>
      {message?.trim() && <p>{message}</p>}
    </div>
    {(state === "partial" || state === "stale") && children}
    {action}
  </div>;
}
