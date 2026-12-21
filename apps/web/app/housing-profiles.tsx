"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase-browser";
import {
  emptyFinancialPreferences,
  normaliseHousingProfile,
  type DestinationPreference,
  type FinancialPreferences,
  type HousingProfile,
  type HouseholdType,
  type HardConstraint,
  type WeightedPreference,
} from "../lib/housing-preferences";

export type HousingProfileInput = {
  name: string;
  householdType: HouseholdType;
  weeklyBudget: number | null;
  preferredAreas: string[];
  hardConstraints: HardConstraint[];
  weightedPreferences: WeightedPreference[];
  destinationPreferences: DestinationPreference[];
  financialPreferences: FinancialPreferences;
  recommendationsEnabled: boolean;
  feedbackProcessingAllowed: boolean;
  onboardingCompleted: boolean;
};

type HousingProfilesContextValue = {
  profiles: HousingProfile[];
  activeProfile: HousingProfile | null;
  loading: boolean;
  error: string;
  selectProfile: (id: string) => void;
  createProfile: (input: HousingProfileInput) => Promise<HousingProfile>;
  updateProfile: (profile: HousingProfile, input: HousingProfileInput) => Promise<HousingProfile>;
  resetProfile: (profile: HousingProfile) => Promise<void>;
  deleteProfile: (profile: HousingProfile) => Promise<void>;
  setDefaultProfile: (profile: HousingProfile) => Promise<void>;
};

const HousingProfilesContext = createContext<HousingProfilesContextValue | null>(null);
const storageName = "cribwise-housing-profiles-v1";

type ProfileRow = {
  id: string;
  account_id: string;
  name: string;
  household_type: HouseholdType;
  weekly_budget: number | null;
  preferred_areas: unknown;
  hard_constraints: unknown;
  weighted_preferences: unknown;
  destination_preferences: unknown;
  financial_preferences: unknown;
  recommendations_enabled: boolean;
  feedback_processing_allowed: boolean;
  onboarding_completed: boolean;
  is_default: boolean;
  version: number;
  updated_at: string;
};

function fromRow(row: ProfileRow): HousingProfile | null {
  return normaliseHousingProfile({
    id: row.id,
    name: row.name,
    householdType: row.household_type,
    weeklyBudget: row.weekly_budget,
    preferredAreas: row.preferred_areas,
    hardConstraints: row.hard_constraints,
    weightedPreferences: row.weighted_preferences,
    destinationPreferences: row.destination_preferences,
    financialPreferences: row.financial_preferences,
    recommendationsEnabled: row.recommendations_enabled,
    feedbackProcessingAllowed: row.feedback_processing_allowed,
    onboardingCompleted: row.onboarding_completed,
    isDefault: row.is_default,
    version: row.version,
    updatedAt: row.updated_at,
  });
}

function toRowInput(input: HousingProfileInput) {
  return {
    name: input.name.trim(),
    household_type: input.householdType,
    weekly_budget: input.weeklyBudget,
    preferred_areas: input.preferredAreas,
    hard_constraints: input.hardConstraints,
    weighted_preferences: input.weightedPreferences,
    destination_preferences: input.destinationPreferences,
    financial_preferences: input.financialPreferences,
    recommendations_enabled: input.recommendationsEnabled,
    feedback_processing_allowed: input.feedbackProcessingAllowed,
    onboarding_completed: input.onboardingCompleted,
  };
}

function guestProfile(id = `guest-${crypto.randomUUID()}`, isDefault = false): HousingProfile {
  return {
    id,
    name: "My housing profile",
    householdType: "individual",
    weeklyBudget: null,
    preferredAreas: [],
    hardConstraints: [],
    weightedPreferences: [],
    destinationPreferences: [],
    financialPreferences: emptyFinancialPreferences,
    recommendationsEnabled: true,
    feedbackProcessingAllowed: false,
    onboardingCompleted: false,
    isDefault,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
}

function parseGuestProfiles(raw: string | null): HousingProfile[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved guest profiles are invalid.");
  const profiles = parsed.map(normaliseHousingProfile);
  if (profiles.some(profile => !profile)) throw new Error("Saved guest profiles are invalid.");
  return profiles as HousingProfile[];
}

export function HousingProfilesProvider({ accountId, children }: { accountId: string | null; children: ReactNode }) {
  const [profiles, setProfiles] = useState<HousingProfile[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    async function load() {
      try {
        if (accountId) {
          if (!supabase) throw new Error("Account storage is unavailable.");
          const { data, error: queryError } = await supabase.from("cribwise_housing_profiles")
            .select("*").order("updated_at", { ascending: false });
          if (queryError) throw queryError;
          const rows = (data ?? []) as ProfileRow[];
          const loaded = rows.map(fromRow);
          if (loaded.some(profile => !profile)) throw new Error("A saved housing profile is invalid.");
          const next = loaded as HousingProfile[];
          const chosen = localStorage.getItem(`${storageName}:${accountId}`) ?? "";
          if (!active) return;
          setProfiles(next);
          setActiveId(next.some(profile => profile.id === chosen)
            ? chosen
            : (next.find(profile => profile.isDefault) ?? next[0])?.id ?? "");
        } else {
          const next = parseGuestProfiles(sessionStorage.getItem(storageName));
          const guest = next.length ? next : [guestProfile("guest-" + crypto.randomUUID(), true)];
          if (!next.length) sessionStorage.setItem(storageName, JSON.stringify(guest));
          const chosen = sessionStorage.getItem(`${storageName}:active`) ?? "";
          if (!active) return;
          setProfiles(guest);
          setActiveId(guest.some(profile => profile.id === chosen)
            ? chosen
            : (guest.find(profile => profile.isDefault) ?? guest[0]).id);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load housing profiles.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [accountId]);

  const persistGuest = useCallback((next: HousingProfile[]) => {
    try {
      sessionStorage.setItem(storageName, JSON.stringify(next));
    } catch (cause) {
      throw new Error(cause instanceof Error ? "Could not save guest profiles in this tab." : "Guest profile storage is unavailable.");
    }
  }, []);

  const selectProfile = useCallback((id: string) => {
    if (!profiles.some(profile => profile.id === id)) throw new Error("Housing profile unavailable.");
    try {
      if (accountId) localStorage.setItem(`${storageName}:${accountId}`, id);
      else sessionStorage.setItem(`${storageName}:active`, id);
      setActiveId(id);
      setError("");
    } catch {
      setError("Could not remember the selected housing profile.");
    }
  }, [accountId, profiles]);

  const createProfile = useCallback(async (input: HousingProfileInput) => {
    setError("");
    if (accountId) {
      if (!supabase) throw new Error("Account storage is unavailable.");
      const { data, error: insertError } = await supabase.from("cribwise_housing_profiles")
        .insert({ account_id: accountId, ...toRowInput(input), is_default: profiles.length === 0 })
        .select("*").single();
      if (insertError) throw insertError;
      const created = fromRow(data as ProfileRow);
      if (!created) throw new Error("The new housing profile did not pass validation.");
      setProfiles(previous => [...previous, created]);
      if (created.isDefault) {
        setActiveId(created.id);
        try {
          localStorage.setItem(`${storageName}:${accountId}`, created.id);
        } catch {
          setError("Profile saved, but this browser could not remember it as selected.");
        }
      }
      return created;
    }
    const created = { ...guestProfile(), ...input, name: input.name.trim(), isDefault: profiles.length === 0 };
    const next = [...profiles, created];
    persistGuest(next);
    setProfiles(next);
    if (created.isDefault) {
      setActiveId(created.id);
      try {
        sessionStorage.setItem(`${storageName}:active`, created.id);
      } catch {
        setError("Profile saved, but this tab could not remember it as selected.");
      }
    }
    return created;
  }, [accountId, persistGuest, profiles.length, selectProfile]);

  const updateProfile = useCallback(async (profile: HousingProfile, input: HousingProfileInput) => {
    setError("");
    let updated: HousingProfile;
    if (accountId) {
      if (!supabase) throw new Error("Account storage is unavailable.");
      const { data, error: updateError } = await supabase.from("cribwise_housing_profiles")
        .update(toRowInput(input)).eq("id", profile.id).eq("account_id", accountId)
        .eq("version", profile.version).select("*").maybeSingle();
      if (updateError) throw updateError;
      const parsed = data ? fromRow(data as ProfileRow) : null;
      if (!parsed) throw new Error("Profile changed on another device. Reload before saving.");
      updated = parsed;
    } else {
      updated = { ...profile, ...input, name: input.name.trim(), version: profile.version + 1, updatedAt: new Date().toISOString() };
      const next = profiles.map(item => item.id === profile.id ? updated : item);
      persistGuest(next);
      setProfiles(next);
      return updated;
    }
    setProfiles(previous => previous.map(item => item.id === updated.id ? updated : item));
    return updated;
  }, [accountId, persistGuest, profiles]);

  const resetProfile = useCallback(async (profile: HousingProfile) => {
    setError("");
    if (accountId) {
      if (!supabase) throw new Error("Account storage is unavailable.");
      const { error: resetError } = await supabase.rpc("reset_cribwise_housing_profile", {
        p_id: profile.id,
        p_version: profile.version,
      });
      if (resetError) throw resetError;
      const { data, error: queryError } = await supabase.from("cribwise_housing_profiles")
        .select("*").eq("id", profile.id).eq("account_id", accountId).maybeSingle();
      if (queryError) throw queryError;
      const updated = data ? fromRow(data as ProfileRow) : null;
      if (!updated) throw new Error("The reset profile could not be reloaded.");
      setProfiles(previous => previous.map(item => item.id === updated.id ? updated : item));
      return;
    }

    const updated: HousingProfile = {
      ...profile,
      weeklyBudget: null,
      preferredAreas: [],
      hardConstraints: [],
      weightedPreferences: [],
      destinationPreferences: [],
      financialPreferences: emptyFinancialPreferences,
      recommendationsEnabled: true,
      feedbackProcessingAllowed: false,
      onboardingCompleted: false,
      version: profile.version + 1,
      updatedAt: new Date().toISOString(),
    };
    const next = profiles.map(item => item.id === profile.id ? updated : item);
    persistGuest(next);
    setProfiles(next);
  }, [accountId, persistGuest, profiles]);

  const deleteProfile = useCallback(async (profile: HousingProfile) => {
    setError("");
    if (accountId) {
      if (!supabase) throw new Error("Account storage is unavailable.");
      const { data, error: deleteError } = await supabase.from("cribwise_housing_profiles")
        .delete().eq("id", profile.id).eq("account_id", accountId).eq("version", profile.version)
        .select("id");
      if (deleteError) throw deleteError;
      if (!data?.length) throw new Error("Profile changed on another device. Reload before deleting.");
    }
    const next = profiles.filter(item => item.id !== profile.id);
    if (!accountId) persistGuest(next);
    setProfiles(next);
    if (activeId === profile.id) {
      const replacement = next.find(item => item.isDefault) ?? next[0];
      if (replacement) selectProfile(replacement.id);
      else setActiveId("");
    }
  }, [accountId, activeId, persistGuest, profiles, selectProfile]);

  const setDefaultProfile = useCallback(async (profile: HousingProfile) => {
    setError("");
    if (accountId) {
      if (!supabase) throw new Error("Account storage is unavailable.");
      const { error: rpcError } = await supabase.rpc("set_cribwise_housing_profile_default", {
        p_id: profile.id,
        p_version: profile.version,
      });
      if (rpcError) throw rpcError;
      const { data, error: queryError } = await supabase.from("cribwise_housing_profiles")
        .select("*").order("updated_at", { ascending: false });
      if (queryError) throw queryError;
      const loaded = ((data ?? []) as ProfileRow[]).map(fromRow);
      if (loaded.some(item => !item)) throw new Error("A saved housing profile is invalid.");
      setProfiles(loaded as HousingProfile[]);
    } else {
      const next = profiles.map(item => ({ ...item, isDefault: item.id === profile.id }));
      persistGuest(next);
      setProfiles(next);
    }
    selectProfile(profile.id);
  }, [accountId, persistGuest, profiles, selectProfile]);

  const activeProfile = profiles.find(profile => profile.id === activeId) ??
    profiles.find(profile => profile.isDefault) ?? profiles[0] ?? null;
  const value = useMemo(() => ({
    profiles, activeProfile, loading, error, selectProfile, createProfile, updateProfile, resetProfile, deleteProfile, setDefaultProfile,
  }), [profiles, activeProfile, loading, error, selectProfile, createProfile, updateProfile, resetProfile, deleteProfile, setDefaultProfile]);

  return <HousingProfilesContext.Provider value={value}>{children}</HousingProfilesContext.Provider>;
}

export function useHousingProfiles() {
  const context = useContext(HousingProfilesContext);
  if (!context) throw new Error("Missing HousingProfilesProvider");
  return context;
}
