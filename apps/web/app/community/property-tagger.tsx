"use client";

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { catalogue, tagChoices, type Lookup, type TagInput, type Target } from "../../lib/property-tags";

type Props = {
  targets: Target[];
  groupId?: string;
  value?: TagInput | null;
  onChange: (value: TagInput | null) => void;
};

export function PropertyTagger({ targets, groupId, value, onChange }: Props) {
  const [directory, setDirectory] = useState<z.infer<typeof catalogue>>([]);
  const [source, setSource] = useState<Lookup["source"]>("search");
  const [lookup, setLookup] = useState("");
  const [level, setLevel] = useState<Target["level"]>("building");
  const [audience, setAudience] = useState<"private" | "public" | "group">(groupId ? "group" : "public");
  const [unresolved, setUnresolved] = useState("");
  const [selected, setSelected] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/community-properties", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setDirectory(catalogue.parse(await response.json()));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const choices = useMemo(() => {
    if (!lookup.trim()) return [];
    return tagChoices(targets, directory, { source, value: lookup, level });
  }, [targets, directory, source, lookup, level]);

  const emit = () => {
    if (unresolved.trim()) {
      onChange({ confirmed: true, audience: "private", unresolved: unresolved.trim(), level });
      return;
    }
    const choice = choices.find((row) => (row.offerId ?? row.row.canonical_id) === selected);
    if (!choice) return;
    onChange({
      confirmed: true,
      level,
      propertyId: choice.row.id,
      canonicalId: choice.row.canonical_id,
      offerId: choice.offerId,
      audience,
    });
  };

  return (
    <fieldset className="property-tagger">
      <legend>Property association <span>(optional)</span></legend>
      {failed && <p role="alert">The reviewed property directory is temporarily unavailable.</p>}
      <label>
        Observation level
        <select aria-label="Observation level" value={level} onChange={(event) => {
          setLevel(event.target.value as Target["level"]);
          setSelected("");
        }}>
          <option value="building">Building</option>
          <option value="dwelling">Dwelling / flat</option>
          <option value="room">Room</option>
        </select>
      </label>
      <label>
        Find property
        <select aria-label="Property lookup source" value={source} onChange={(event) => {
          setSource(event.target.value as Lookup["source"]);
          setLookup("");
          setSelected("");
        }}>
          <option value="search">Canonical search</option>
          <option value="address">Address lookup</option>
          <option value="saved">Saved property</option>
          <option value="import">Imported listing URL</option>
        </select>
      </label>
      {source === "saved" ? (
        <label>
          Saved property
          <select aria-label="Saved property" value={lookup} onChange={(event) => {
            setLookup(event.target.value);
            setSelected("");
          }}>
            <option value="">Choose a saved property</option>
            {directory.filter((row) => row.listingId).map((row) => (
              <option key={row.listingId} value={row.listingId}>{row.label ?? row.address ?? row.propertyId}</option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          {source === "address" ? "Address" : source === "import" ? "Listing URL" : "Search"}
          <input
            aria-label="Property lookup"
            value={lookup}
            onChange={(event) => {
              setLookup(event.target.value);
              setSelected("");
            }}
            maxLength={200}
            placeholder={source === "address" ? "Flat 2, 10 Example Street, M14" : source === "import" ? "https://..." : "Property name or reference"}
          />
        </label>
      )}
      {choices.length > 0 && (
        <fieldset className="property-choices">
          <legend>{choices.length === 1 ? "Confirm property" : "Multiple matches — confirm one"}</legend>
          {choices.map((choice) => {
            const key = choice.offerId ?? choice.row.canonical_id;
            return (
              <label key={key}>
                <input type="radio" name="property-choice" value={key} checked={selected === key} onChange={() => setSelected(key)} />
                {choice.label}
                {choice.offerId ? " · Rental offer" : ""}
              </label>
            );
          })}
        </fieldset>
      )}
      {!unresolved && choices.length === 0 && lookup.trim() && (
        <p className="kw-caption">No confirmed match. Use the unresolved reference if the property is private or not listed.</p>
      )}
      <label>
        Association audience
        <select aria-label="Property association audience" value={audience} onChange={(event) => setAudience(event.target.value as typeof audience)}>
          {!groupId && <option value="public">Public</option>}
          {groupId && <option value="group">Private group</option>}
          <option value="private">Only me</option>
        </select>
      </label>
      <label>
        Unresolved reference <span>(kept private)</span>
        <input
          aria-label="Unresolved property reference"
          value={unresolved}
          maxLength={160}
          onChange={(event) => {
            setUnresolved(event.target.value);
            setSelected("");
          }}
          placeholder="Imported property name or address"
        />
      </label>
      <div className="property-tag-actions">
        <button type="button" disabled={unresolved.trim() ? !unresolved.trim() : !selected} onClick={emit}>
          {value ? "Update association" : "Confirm association"}
        </button>
        {value && <button type="button" onClick={() => onChange(null)}>Remove association</button>}
      </div>
    </fieldset>
  );
}
