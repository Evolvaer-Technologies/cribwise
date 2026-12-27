"use client";

import { useState } from "react";
import { VoiceInput } from "./community/voice-input";
import { describeHome } from "../lib/kriby-home";
import "./listing-message.css";

export function ListingMessage({ text, setText, onCheck, onManual }: {
  text: string;
  setText: (text: string) => void;
  onCheck: (fields: ReturnType<typeof describeHome>) => void;
  onManual?: () => void;
}) {
  const [listening, setListening] = useState(false);
  return <>
      <div className="listing-message">
        <textarea aria-label="Home description" rows={4} maxLength={600} readOnly={listening}
          value={text} onChange={e => setText(e.target.value)}
          placeholder="Oak House, £140 a week for 44 weeks, £300 deposit" />
        <div className="listing-send">
          <VoiceInput subject="home description" value={text} onChange={setText}
            listening={listening} setListening={setListening} />
          <button type="button" className="cw-pill blue" disabled={listening || !text.trim()}
            onClick={() => onCheck(describeHome(text))}>Check details <span aria-hidden="true">→</span></button>
        </div>
      </div>
      {onManual && <button type="button" className="listing-manual" disabled={listening}
        onClick={onManual}>Enter manually</button>}
  </>;
}
