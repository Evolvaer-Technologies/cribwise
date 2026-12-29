import { useRef, useState } from "react";

export function ShareLink({ url, example = false, disabled = false }: {
  url: string;
  example?: boolean;
  disabled?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback(example ? "Example link copied." : "Invitation link copied.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback("Copy the link from the selected field.");
    }
  }

  return (
    <div className="group-share-link">
      <input ref={field} aria-label={example ? "Example link" : "Invite link"} readOnly
        value={url} onFocus={event => event.target.select()} />
      <button type="button" disabled={disabled} onClick={copy}>
        {example ? "Copy example link" : "Copy invite link"}
      </button>
      <small role="status">{feedback}</small>
    </div>
  );
}
