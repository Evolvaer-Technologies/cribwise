import { useState } from "react";

const checks = [
  "Confirm rent, deposit and fees",
  "Check for damp and repairs",
  "Ask about alarms and safety records",
  "Check your usual travel route",
  "Confirm included bills and caps",
  "Review tenancy and move-in dates",
];

export function ViewingChecklist() {
  const [done, setDone] = useState<string[]>([]);
  return (
    <details className="viewing-checklist">
      <summary>Viewing checklist · {done.length}/{checks.length}</summary>
      <progress aria-label="Viewing checks completed" max={checks.length} value={done.length} />
      <p>Private to this tab. Switching groups or reloading clears your checks.</p>
      {checks.map(check => (
        <label className="group-check" key={check}>
          <input type="checkbox" checked={done.includes(check)}
            onChange={event => setDone(event.target.checked
              ? [...done, check] : done.filter(item => item !== check))} />
          {check}
        </label>
      ))}
    </details>
  );
}
