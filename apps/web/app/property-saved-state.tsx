"use client";

import type { SavedPropertyReference } from "@evolvaer/contracts";
import { useFlatDemo } from "./flat-demo";
import { useLibrary } from "./library";
import type { Listing } from "./houses/catalog";
import { supabase } from "../lib/supabase-browser";

export async function sharePropertyWithGroup(
  groupId:string,
  listingId:string,
  propertyId:string|null,
  statusId:string|null,
) {
  if(!supabase) throw new Error("Sign in required");
  const { data,error }=await supabase.rpc("share_cribwise_group_property",{
    p_group_id:groupId,
    p_listing_id:listingId,
    p_property_id:propertyId,
    p_status_id:statusId,
    p_idempotency_key:crypto.randomUUID(),
  });
  if(error||!data) throw new Error("Could not share this property with the group");
  return String(data);
}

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
