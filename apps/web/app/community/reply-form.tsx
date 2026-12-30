import { useId } from "react";
import { Icon } from "./post-media";

export function ReplyToggle({ count, open, toggle, unsent }: {
  count?: number;
  unsent: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const hint = useId();
  const label = count === undefined ? "Reply to comment" : count + (count === 1 ? " reply" : " replies");
  const action = open ? "Hide " + label : count === 0 ? "Reply · 0 replies" : label;
  return (
    <>
    <button aria-describedby={!open && unsent ? hint : undefined} className="reply-toggle" aria-expanded={open} aria-label={action} onClick={toggle}>
      <Icon name="Unanswered" />
      {open ? "Hide" : count ? label : "Reply"}
    </button>
    {!open && unsent && <small id={hint} className="reply-unsent">Unsent reply</small>}
    </>
  );
}

export function ReplyForm({ value, onChange, audience, busy, onReply, onDraft }: {
  value: string;
  onChange: (text: string) => void;
  audience: string;
  busy?: boolean;
  onReply: () => void;
  onDraft?: () => void;
}) {
  const hint = useId();
  const disabled = busy || !value.trim();
  return (
    <form className="reply-form" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled) onReply();
    }}>
      <small id={hint}>{audience}</small>
      <textarea
        aria-label="Your answer"
        aria-describedby={hint}
        placeholder="Write a reply…"
        name="reply"
        rows={2}
        maxLength={1200}
        required
        readOnly={busy}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value.length >= 1100 && <small role="status">{1200 - value.length} characters left</small>}
      {onDraft && <button type="button" disabled={disabled} onClick={onDraft}>Save draft</button>}
      <button className="cw-pill blue" disabled={disabled}>Reply</button>
    </form>
  );
}
