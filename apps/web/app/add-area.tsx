"use client";

import { useState } from "react";
import { normalizeAreas } from "../lib/areas";
import "./add-area.css";

export function AddArea({ selected, onChange }: { selected: string[]; onChange: (areas: string[]) => void }) {
  const [value, setValue] = useState("");
  const next = normalizeAreas([...selected, value]);
  const canAdd = next.length > selected.length;
  function add() {
    if (!canAdd) return;
    onChange(next);
    setValue("");
  }
  return <div className="add-area">
    <input aria-label="Add a city or area" placeholder="Enter a city or area" value={value}
      maxLength={100} disabled={selected.length >= 5} onChange={event => setValue(event.target.value)}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          add();
        }
      }} />
    <button type="button" disabled={!canAdd} onClick={add}>Add</button>
  </div>;
}
