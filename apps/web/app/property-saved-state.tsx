"use client";

import type { SavedPropertyReference } from "@evolvaer/contracts";
import { useFlatDemo } from "./flat-demo";
import { useLibrary } from "./library";
import type { Listing } from "./houses/catalog";

export function canonicalSavedReference(home: Pick<Listing,"id"|"origin">, propertyId: string | null = null): SavedPropertyReference {
  return savedPropertyReferenceFor(home.origin === "demo" ? "demo" : "published", home.id, propertyId);
}

export function savedPropertyReferenceFor(kind: SavedPropertyReference["kind"], listingId: string, propertyId: string | null = null): SavedPropertyReference {
  return { kind, listingId, propertyId };
}

export function propertySavedStateAdapter(
  demoHouse: string[],
  accountHouse: string[],
  demoTray: string[],
  accountTray: string[],
) {
  const unique = (ids: string[]) => [...new Set(ids)];
  return {
    saved: unique([...accountHouse, ...demoHouse]),
    tray: unique([...accountTray, ...demoTray]),
    isSaved(reference: SavedPropertyReference) {
      return reference.kind === "demo"
        ? unique(demoHouse).includes(reference.listingId)
        : unique(accountHouse).includes(reference.listingId);
    },
    isCompared(reference: SavedPropertyReference) {
      return reference.kind === "demo"
        ? unique(demoTray).includes(reference.listingId)
        : unique(accountTray).includes(reference.listingId);
    },
  };
}

export function usePropertySavedState() {
  const demo = useFlatDemo();
  const library = useLibrary();
  const adapter = propertySavedStateAdapter(
    demo.marks.house,
    library.house,
    demo.marks.tray,
    library.tray,
  );

  function isSaved(home: Pick<Listing,"id"|"origin">) {
    return adapter.isSaved(canonicalSavedReference(home));
  }
  function isCompared(home: Pick<Listing,"id"|"origin">) {
    return adapter.isCompared(canonicalSavedReference(home));
  }
  async function toggle(home: Listing, kind: "house" | "tray") {
    if (home.origin === "demo") {
      demo.toggle(kind, home.id);
      return;
    }
    await library.toggle(kind, home);
  }
  return {
    adapter,
    isSaved,
    isCompared,
    toggle,
    ready: library.ready,
    busy: library.busy,
  };
}
