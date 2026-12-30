import { useEffect, useRef, useState } from "react";
import { ListingMessage } from "../listing-message";
import type { describeHome } from "../../lib/kriby-home";
import type { OptionInput } from "./draft";

type Suggestions = ReturnType<typeof describeHome>;

const details = [
  ["name", "Name", "", ""],
  ["weeklyRent", "Weekly rent", "£", ""],
  ["contractWeeks", "Contract", "", " weeks"],
  ["deposit", "Deposit", "£", ""],
] as const;

export function DescribeOption({ option, side, close, apply }: {
  option: OptionInput;
  side: string;
  close: () => void;
  apply: (fields: Partial<Suggestions>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestions>();
  useEffect(() => { dialog.current?.showModal(); }, []);

  const [excluded, setExcluded] = useState<Partial<Record<keyof Suggestions, boolean>>>({});
  const fields: Partial<Suggestions> = {};
  if (suggestions) {
    for (const key of ["name", "weeklyRent", "contractWeeks", "deposit"] as const) {
      if (!option[key].trim() && suggestions[key]) fields[key] = suggestions[key];
    }
  }
  const selected = { ...fields };
  for (const [key] of details) if (excluded[key]) delete selected[key];
  const canApply = Object.keys(selected).length > 0 && !!(option.name.trim() || selected.name);

  return <dialog className="describe-dialog" ref={dialog} onClose={close} aria-labelledby="describe-title">
    <div className="listing-heading">
      <h2 id="describe-title">Home {side} with Kriby</h2>
      <button aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </div>
    {!suggestions ? <>
      <p className="kriby-reply"><b aria-hidden="true">✦</b>What do you know about this home? Type or speak. I’ll only suggest missing details.</p>
      <details className="description-examples">
        <summary>See examples</summary>
        <q>Oak House, £140 a week for 44 weeks.</q>
        <q>River flat, £165 per week, £300 deposit.</q>
      </details>
      <ListingMessage text={text} setText={setText} onCheck={values => {
        setExcluded({});
        setSuggestions(values);
      }} />
    </> : <>
      <p className="description-quote">{text}</p>
      <p className="kriby-reply" role="status"><b aria-hidden="true">✦</b>
        {!option.name.trim() && !fields.name ? "Include a name for this home."
          : !Object.keys(fields).length ? "No new details found. Try a weekly rent, contract length or deposit."
          : !option.name.trim() && !selected.name ? "Select a home name to continue."
          : "Which details should I add?"}
      </p>
      <div className="description-preview">
        {details.map(([key, label, prefix, suffix]) => fields[key] && (
          <label key={key}>
            <input type="checkbox" checked={!excluded[key]}
              onChange={event => setExcluded({ ...excluded, [key]: !event.target.checked })} />
            <span>{label}</span>
            <strong>{prefix}{fields[key]}{suffix}</strong>
          </label>
        ))}
      </div>
      {Object.keys(fields).length > 0 && <button type="button" className="cw-pill blue" disabled={!canApply} onClick={() => {
        apply(selected);
        dialog.current?.close();
      }}>Use these details</button>}
      <button className="listing-manual" onClick={() => setSuggestions(undefined)}>Edit description</button>
    </>}
  </dialog>;
}
