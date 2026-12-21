"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AreaMap } from "./onboarding/area-map";
import { shortcuts, type Place } from "../lib/area-search";
import { AddArea } from "./add-area";
import { areas, type Area } from "../lib/areas";

import { useAccount } from "./account-session";
import { defaults } from "./onboarding/preferences";
import { useHousingProfiles } from "./housing-profiles";

export function AreaPreferences() {
  const router = useRouter();
  const [selected, setSelected] = useState<Area[]>([]);
  const [places, setPlaces] = useState<Place[]>(shortcuts);
  const [error, setError] = useState("");
  const { profile, savePreferences } = useAccount();
  const { activeProfile, updateProfile } = useHousingProfiles();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setSelected(activeProfile?.preferredAreas ?? profile?.preferredAreas ?? []);
  }, [activeProfile, profile]);

  function toggle(area: Area) {
    setSelected((current) => current.includes(area)
      ? current.filter((item) => item !== area)
      : current.length < 5 ? [...current, area] : current);
  }

  async function save(areasToSave: Area[]) {
    if (!profile || busy) return;
    setBusy(true);
    try {
      if (activeProfile) {
        await updateProfile(activeProfile, { ...activeProfile, preferredAreas: areasToSave });
      }
      await savePreferences(profile.preferences ?? defaults, areasToSave);
    } catch {
      setBusy(false);
      setError(profile.userId ? "Couldn’t save your areas. Check your connection and try again." : "This browser could not save your area choices. Check that site storage is available.");
      return;
    }
    router.push(new URLSearchParams(window.location.search).get("from") === "examples" ? "/examples#comparisons" : "/houses");
  }

  return (
    <div className="area-preferences">
      <AreaMap selected={selected} places={places} />
      <section className="content preferences">
        <p className="eyebrow">Personalise Kribwise</p>
        <h1>Where are you looking?</h1>
        <p>Choose up to five places. Houses and Examples will use your selected areas. Clear your choices to browse every sample area.</p>
        <p className="preference-note">{profile?.userId ? "These choices are saved to your account." : "Guest choices clear when you close or refresh this tab."}</p>
        <fieldset disabled={!profile || busy}>
          <legend>Choose areas <span>{selected.length} of 5 selected</span></legend>
          <AddArea selected={selected} onChange={setSelected} onPlace={place =>
            setPlaces(previous => [place, ...previous.filter(p => p.name !== place.name)])} />
          <div className="area-choices">
            {Array.from(new Set([...areas, ...selected])).map((area) => (
              <label key={area} className="area-choice">
                <input type="checkbox" checked={selected.includes(area)} disabled={selected.length === 5 && !selected.includes(area)} onChange={() => toggle(area)} />
                <span>{area}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="actions">
          <button className="button" type="button" disabled={!profile || busy} onClick={() => save(selected)}>{selected.length ? "Show my areas" : "Browse all examples"}</button>
          {selected.length > 0 && <button type="button" disabled={busy} className="clear-areas" onClick={() => save([])}>Clear areas and browse all</button>}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
