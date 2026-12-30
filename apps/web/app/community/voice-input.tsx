"use client";

import { useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function VoiceInput({ subject = "post", value, onChange, listening, setListening }: {
  subject?: "post" | "home description";
  value: string;
  onChange: (text: string) => void;
  listening: boolean;
  setListening: (active: boolean) => void;
}) {
  const [dictation, setDictation] = useState<{ text: string; previousLength: number } | null>(null);
  useEffect(() => {
    if (dictation && dictation.text !== value) setDictation(null);
  }, [dictation, value]);
  const current = useRef<Recognition | null>(null);
  const consent = useRef(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    function cancel() {
      const session = current.current;
      current.current = null;
      session?.abort();
    }
    function hide() {
      if (document.hidden && current.current) {
        cancel();
        setListening(false);
        setMessage("Dictation cancelled.");
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cancel();
    };
  }, [setListening]);

  useEffect(() => {
    if (!listening) return;
    const timer = window.setTimeout(() => {
      const session = current.current;
      current.current = null;
      session?.abort();
      setListening(false);
      setMessage("Dictation timed out. Try a shorter phrase.");
    }, 45000);
    return () => window.clearTimeout(timer);
  }, [listening, setListening]);

  function toggle() {
    if (current.current) {
      current.current.stop();
      return;
    }
    const browser = window as SpeechWindow;
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) return setMessage("Dictation is unavailable here. Type or use your keyboard mic.");
    if (!consent.current && !window.confirm(
      "Your browser may send audio to its speech service. Avoid private details. Review the text before continuing. Start dictation?"
    )) return;
    consent.current = true;
    const failure = "Couldn’t dictate. Check microphone access or type instead.";
    try {
      const session = new Speech();
      current.current = session;
      session.lang = navigator.language || "en-GB";
      let feedback = "No speech detected. Try again or type instead.";
      session.onresult = ({ results }) => {
        if (current.current !== session) return;
        const words = results[0]?.[0]?.transcript.trim();
        if (!words) return;
        const next = value + (value && !/\s$/.test(value) ? " " : "") + words;
        if (next.length > 600) {
          feedback = "That would exceed 600 characters. Try a shorter phrase.";
          return;
        }
        if (subject === "post") setDictation({ text: next, previousLength: value.length });
        onChange(next);
        feedback = "";
      };
      session.onend = () => {
        if (current.current !== session) return;
        current.current = null;
        setListening(false);
        setMessage(feedback);
      };
      session.onerror = () => {
        feedback = failure;
        session.onend();
      };
      setMessage("");
      setListening(true);
      setDictation(null);
      session.start();
    } catch {
      current.current = null;
      setListening(false);
      setMessage(failure);
    }
  }

  return <>
    <button type="button" className="voice-input" aria-pressed={listening}
      aria-label={listening ? "Stop dictation" : "Dictate " + subject} onClick={toggle}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {listening ? <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /> :
          <><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6" /></>}
      </svg>
      {subject === "post" && <span aria-hidden="true">{listening ? "Stop" : "Dictate"}</span>}
    </button>
    {!listening && dictation && dictation.text === value && <div className="voice-review">
      <span role="status">Check the text before posting.</span>
      <button type="button" aria-label="Undo dictation" onClick={() => {
        onChange(value.slice(0, dictation.previousLength));
        setDictation(null);
      }}>Undo</button>
    </div>}
    {(listening || message) && <span className="voice-status" role="status">{listening ? "Listening… Tap stop to finish." : message}</span>}
  </>;
}
