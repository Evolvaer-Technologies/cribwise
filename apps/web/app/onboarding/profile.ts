import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { areaStorageKey, normalizeAreas, type Area } from "../../lib/areas";
import { supabase } from "../../lib/supabase-browser";
import { defaults, normalizePreferences, preferencesKey } from "./preferences";

type Preferences = typeof defaults;
export type Profile = {
  userId: string | null;
  preferences: Preferences | null;
  preferredAreas: Area[];
};

function guestProfile(): Profile {
  const guest: Profile = { userId: null, preferences: null, preferredAreas: [] };
  try {
    guest.preferences = normalizePreferences(JSON.parse(localStorage.getItem(preferencesKey) ?? "null"));
    guest.preferredAreas = normalizeAreas(JSON.parse(localStorage.getItem(areaStorageKey) ?? "[]"));
  } catch {
    // Browsing works even if the browser blocks storage.
  }
  return guest;
}

function accountProfile(user: User): Profile {
  const data = user.user_metadata.cribwise;
  return {
    userId: user.id,
    preferences: normalizePreferences(data),
    preferredAreas: normalizeAreas(data?.areas),
  };
}

export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const owner = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) {
      setProfile(guestProfile());
      return;
    }
    const client = supabase;
    let version = 0;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      const id = user?.id ?? null;
      if (owner.current === id && event !== "USER_UPDATED" && event !== "INITIAL_SESSION") return;
      owner.current = id;
      const request = ++version;
      if (!user) {
        setProfile(guestProfile());
        return;
      }
      if (event !== "INITIAL_SESSION") {
        setProfile(accountProfile(user));
        return;
      }
      // Refresh cached metadata after a change on another device, outside the auth callback.
      setTimeout(async () => {
        if (request !== version) return;
        const result = await client.auth.getUser().catch(() => null);
        if (request === version) setProfile(accountProfile(result?.data.user ?? user));
      }, 0);
    });
    return () => {
      version++;
      data.subscription.unsubscribe();
    };
  }, []);

  async function savePreferences(preferences: Preferences, areas: Area[]) {
    if (!profile) throw new Error("Profile is loading");
    const next = { ...profile, preferences, preferredAreas: areas };
    if (profile.userId) {
      if (!supabase || owner.current !== profile.userId) throw new Error("Session changed");
      const { data, error } = await supabase.auth.updateUser({ data: { cribwise: { ...preferences, areas } } });
      if (error || data.user?.id !== profile.userId || owner.current !== profile.userId) {
        throw new Error("Profile update failed");
      }
      setProfile(accountProfile(data.user));
    } else {
      if (owner.current) throw new Error("Session changed");
      localStorage.setItem(preferencesKey, JSON.stringify(preferences));
      localStorage.setItem(areaStorageKey, JSON.stringify(areas));
      setProfile(next);
    }
  }

  return { profile, savePreferences };
}
