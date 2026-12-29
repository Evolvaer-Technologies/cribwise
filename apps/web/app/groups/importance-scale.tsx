import { useState } from "react";

const levels = ["Nice to have", "Low", "Moderate", "High", "Top priority"];

export function ImportanceScale({ value, onChange, busy }: {
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
}) {
  return <fieldset className="priority-scale" disabled={busy}>
    <legend>Importance · {value}/5</legend>
    {levels.map((label, index) => {
      const level = String(index + 1);
      return <button key={level} type="button" aria-pressed={value === level}
        title={label} aria-label={`Importance ${level} of 5`} onClick={() => onChange(level)}>
        <span aria-hidden="true" style={{ height: 4 + index * 4 }} />
        {level}
      </button>;
    })}
    <output>{levels[Number(value) - 1]} · {value}/5</output>
  </fieldset>;
}

export function SavedImportance({ weight, busy, onSave }: {
  weight: number;
  busy: boolean;
  onSave: (value: number) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) return <button type="button" disabled={busy} onClick={() => setDraft(String(weight))}>
    Edit importance · {weight}/5
  </button>;
  return <>
    <ImportanceScale value={draft} onChange={setDraft} busy={busy} />
    <div className="priority-actions">
      <button type="button" disabled={busy || Number(draft) === weight} onClick={async () => {
        if (await onSave(Number(draft))) setDraft(null);
      }}>Save importance</button>
      <button type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
    </div>
  </>;
}
