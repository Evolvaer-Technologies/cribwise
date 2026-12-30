import { useEffect, useState } from "react";
import type { LocalOption } from "../../lib/local-comparisons";
import { privateInput } from "../../lib/data-origin";
import { usableListingUrl } from "../../lib/listing-url";

export type OptionInput = {
  originalSide?: string;
  key: number;
  name: string;
  area: string;
  weeklyRent: string;
  deposit: string;
  bills: LocalOption["bills"];
  internet: LocalOption["internet"];
  roomType: string;
  contractWeeks: string;
  commuteMinutes: string;
  commuteMode: LocalOption["commuteMode"];
  pros: string;
  concerns: string;
  reviewedByUser: boolean;
  listingUrl: string;
  sourceUrl: string;
  images: string[];
};

export const emptyOption: OptionInput = {
  key: 0,
  name: "",
  area: "",
  weeklyRent: "",
  deposit: "",
  bills: "unknown",
  internet: "unknown",
  roomType: "",
  contractWeeks: "",
  commuteMinutes: "",
  commuteMode: "unknown",
  pros: "",
  concerns: "",
  reviewedByUser: false,
  listingUrl: "",
  sourceUrl: "",
  images: [],
};

type Draft = {
  options: OptionInput[];
  title: string;
  destination: string;
  photoLinks: string[];
  step: number;
  reviewFrom?: number;
};

const storageKey = "kribwise:new-comparison:v1";

function validDraft(value: Draft): boolean {
  return privateInput(value) && typeof value.title === "string" && typeof value.destination === "string"
    && (value.reviewFrom === undefined || [0, 1, 2].includes(value.reviewFrom))
    && Number.isInteger(value.step) && value.step >= 0 && value.step < 4
    && Array.isArray(value.options) && value.options.length >= 2
    && Array.isArray(value.photoLinks) && value.photoLinks.length === value.options.length
    && value.photoLinks.every(link => typeof link === "string")
    && value.options.every(option => privateInput(option) &&
      Object.entries(emptyOption).every(([field, example]) =>
        typeof option[field as keyof OptionInput] === typeof example)
      && Array.isArray(option.images) && option.images.length <= 8
      && option.images.every(url => typeof url === "string" && usableListingUrl(url))
      && (!option.sourceUrl || usableListingUrl(option.sourceUrl))
      && (!value.step || option.name.trim()));
}

// The library provider remounts on identity changes. Only explicit recovery
// consent lets an unfinished comparison survive a refresh in this tab.
export function useDraft(owner: string | null | undefined) {
  const [guidedRevision, setGuidedRevision] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recover, setRecover] = useState(false);
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState("");

  useEffect(() => {
    if (owner === undefined) return;
    try {
      const data = sessionStorage.getItem(storageKey);
      if (data) {
        const saved = JSON.parse(data);
        if (saved.owner === owner && validDraft(saved.draft)) {
          setDraft(saved.draft);
          setRecover(true);
        } else sessionStorage.removeItem(storageKey);
      }
    } catch {
      setWarning("Refresh recovery is unavailable in this tab.");
    }
    setReady(true);
  }, [owner]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (draft && recover) sessionStorage.setItem(storageKey, JSON.stringify({ owner, draft }));
      else sessionStorage.removeItem(storageKey);
      setWarning("");
    } catch {
      setWarning("Couldn’t update browser storage. Keep this tab open and avoid refreshing.");
    }
  }, [ready, owner, draft, recover]);

  function startGuidedDraft(options: OptionInput[]) {
    if (draft || !ready) return;
    setDraft({ options, title: "", destination: "", photoLinks: options.map(() => ""), step: 3 });
    setGuidedRevision(current => current + 1);
  }

  return { guidedRevision, startGuidedDraft, draft, setDraft, recover, setRecover, ready, warning };
}
