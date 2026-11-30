"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { areas, areaStorageKey, type Area } from "../lib/areas";

export function AreaPreferences() {
  const router = useRouter();
  const [selected, setSelected] = useState<Area[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(areaStorageKey) ?? "[]");
      if (Array.isArray(saved)) {
        setSelected(saved.filter((item): item is Area => areas.includes(item as Area)).slice(0, 5));
      }
    } catch {
      setSelected([]);
    }
    setReady(true);
  }, []);

  function toggle(area: Area) {
    setSelected((current) => current.includes(area)
      ? current.filter((item) => item !== area)
      : current.length < 5 ? [...current, area] : current);
  }

  function save(areasToSave: Area[]) {
    try {
      localStorage.setItem(areaStorageKey, JSON.stringify(areasToSave));
    } catch {
      setError("This browser could not save your area choices. Check that site storage is available.");
      return;
    }
    router.push("/");
  }

  return (
    <section className="content preferences">
      <p className="eyebrow">Personalise Cribwise</p>
      <h1>Which areas do you know?</h1>
      <p>Choose up to five places. Your home page will show a separate comparison carousel for each one. Clear your choices to browse every sample area.</p>
      <p className="preference-note">These choices are saved in this browser.</p>
      <fieldset>
        <legend>Choose areas <span>{selected.length} of 5 selected</span></legend>
        <div className="area-choices">
          {areas.map((area) => (
            <label key={area} className="area-choice">
              <input type="checkbox" checked={selected.includes(area)} disabled={selected.length === 5 && !selected.includes(area)} onChange={() => toggle(area)} />
              <span>{area}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="actions">
        <button className="button" type="button" disabled={!ready} onClick={() => save(selected)}>{selected.length ? "Show my areas" : "Browse all examples"}</button>
        {selected.length > 0 && <button type="button" className="clear-areas" onClick={() => save([])}>Clear areas and browse all</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
