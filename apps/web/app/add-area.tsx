"use client";

import { useEffect, useId, useState } from "react";
import { normalizeAreas } from "../lib/areas";
import { findPlaces, shortcuts, type Place } from "../lib/area-search";
import "./add-area.css";

export function AddArea({ selected, onChange, onPlace, onDraft }: {
  selected: string[]; onChange: (areas: string[]) => void; onPlace?: (place: Place) => void; onDraft?: (text: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [remote, setRemote] = useState<Place[]>([]);
  const [status, setStatus] = useState("");
  const query = value.trim().toLowerCase();
  const visible = open && !!query && selected.length < 5;
  const local = shortcuts.filter(p => p.name.toLowerCase().includes(query));
  const options = [...local, ...remote.filter(p => !local.some(l => l.name === p.name && p.detail.endsWith("United Kingdom")))]
    .filter(p => !selected.some(s => s.toLowerCase() === p.name.toLowerCase())).slice(0, 5);
  const canAdd = normalizeAreas([...selected, value]).length > selected.length;

  useEffect(() => {
    setRemote([]);
    setActive(-1);
    setStatus("");
    if (!visible || query.length < 2) return;
    const controller = new AbortController();
    setStatus("Searching…");
    const timer = setTimeout(async () => {
      try {
        const places = await findPlaces(query, AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]));
        if (!controller.signal.aborted) {
          setRemote(places);
          setStatus("");
        }
      } catch {
        if (!controller.signal.aborted) setStatus("Search unavailable. You can still add your area.");
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, visible]);

  function add(place?: Place) {
    const next = normalizeAreas([...selected, place?.name ?? value]);
    if (next.length === selected.length) return;
    if (place) onPlace?.(place);
    onChange(next);
    setValue("");
    onDraft?.("");
    setOpen(false);
  }

  return <div className="add-area">
    <input aria-label="Add a city or area" placeholder="Type a city or neighbourhood" value={value}
      role="combobox" aria-autocomplete="list" autoComplete="off" aria-expanded={visible}
      aria-controls={visible ? id : undefined} aria-activedescendant={visible && options[active] ? id + active : undefined}
      maxLength={100} disabled={selected.length >= 5} onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)} onChange={event => { setValue(event.target.value); onDraft?.(event.target.value); setOpen(true); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") setOpen(false);
        if (event.key === "Enter") {
          event.preventDefault();
          add(visible ? options[active] : undefined);
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
          if (!options.length) return;
          const next = event.key === "ArrowDown" ? (active + 1) % options.length : active < 1 ? options.length - 1 : active - 1;
          setActive(next);
          document.getElementById(id + next)?.scrollIntoView({ block: "nearest" });
        }
      }} />
    <button type="button" disabled={!canAdd} onClick={() => add()}>Add</button>
    {visible && <div className="area-menu" onMouseDown={e => e.preventDefault()}>
      <div id={id} role="listbox" aria-label="Suggested places">
        {options.map((place,i) => <div key={i} id={id + i} role="option" aria-selected={active === i}
          onClick={() => add(place)}>
          <strong>{place.name}</strong><small>{place.detail}</small>
        </div>)}
      </div>
      <small role="status">{status || (!options.length ? query.length < 2 ? "Keep typing for suggestions" : "No other matches. Add your own area above." : "Photon · © OpenStreetMap contributors")}</small>
    </div>}
  </div>;
}
