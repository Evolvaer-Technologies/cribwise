import { useEffect, useRef, useState } from "react";
import { ListingMessage } from "../listing-message";
import type { describeHome } from "../../lib/kriby-home";
import type { OptionInput } from "./draft";

type Suggestions = ReturnType<typeof describeHome>;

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

  const fields: Partial<Suggestions> = {};
  if (suggestions) {
    for (const key of ["name", "weeklyRent", "contractWeeks", "deposit"] as const) {
      if (!option[key].trim() && suggestions[key]) fields[key] = suggestions[key];
    }
  }
  const canApply = Object.keys(fields).length > 0 && !!(option.name.trim() || fields.name);

  return <dialog className="describe-dialog" ref={dialog} onClose={close} aria-labelledby="describe-title">
    <div className="listing-heading">
      <h2 id="describe-title">Home {side} with Kriby</h2>
      <button aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </div>
    {!suggestions ? <>
      <p>Type or say the home’s name, weekly rent and contract length. I’ll only fill empty fields.</p>
      <ListingMessage text={text} setText={setText} onCheck={setSuggestions} />
    </> : <>
      <p role="status">{canApply ? "Check these additions. You can edit costs in the next step."
        : !option.name.trim() && !fields.name ? "Include a name for this home."
        : "No new details found. Try a weekly rent, contract length or deposit."}</p>
      <dl>
        {fields.name && <><dt>Name</dt><dd>{fields.name}</dd></>}
        {fields.weeklyRent && <><dt>Weekly rent</dt><dd>£{fields.weeklyRent}</dd></>}
        {fields.contractWeeks && <><dt>Contract</dt><dd>{fields.contractWeeks} weeks</dd></>}
        {fields.deposit && <><dt>Deposit</dt><dd>£{fields.deposit}</dd></>}
      </dl>
      {canApply && <button className="cw-pill blue" onClick={() => {
        apply(fields);
        dialog.current?.close();
      }}>Use these details</button>}
      <button className="listing-manual" onClick={() => setSuggestions(undefined)}>Edit description</button>
    </>}
  </dialog>;
}
