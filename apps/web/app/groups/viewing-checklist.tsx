import { useState } from "react";

const checks = [
  "Confirm rent, deposit and fees",
  "Check for damp and repairs",
  "Ask about alarms and safety records",
  "Check your usual travel route",
  "Confirm included bills and caps",
  "Review tenancy and move-in dates",
];

export function ViewingChecklist({progress}: {
  progress?: {done:string[]; onChange:(next:string[])=>void};
}) {
  const [local, setLocal] = useState<string[]>([]);
  const done = progress?.done ?? local;
  const setDone = progress?.onChange ?? setLocal;
  const [remaining, setRemaining] = useState(false);
  return (
    <details className="viewing-checklist">
      <summary>Viewing checklist · {done.length}/{checks.length}</summary>
      <progress aria-label="Viewing checks completed" max={checks.length} value={done.length} />
      <p>{progress ? "Private to this home’s preview. Clears on refresh." : "Private to this tab. Switching groups or reloading clears your checks."}</p>
      <button type="button" aria-pressed={remaining} onClick={() => setRemaining(!remaining)}>
        Remaining · {checks.length - done.length}
      </button>
      {done.length === checks.length && <p role="status">All checks complete</p>}
      {checks.filter(check => !remaining || !done.includes(check)).map(check => (
        <label className="group-check" key={check}>
          <input type="checkbox" checked={done.includes(check)}
            onChange={event => setDone(event.target.checked
              ? [...done, check] : done.filter(item => item !== check))} />
          <span>{check}</span>
        </label>
      ))}
    </details>
  );
}
