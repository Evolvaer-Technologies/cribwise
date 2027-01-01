"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";
import { ViewingPreviewProvider } from "./viewings/preview";
import { LibraryProvider } from "./library";
import { FlatDemoProvider } from "./flat-demo";
import { useProfile } from "./onboarding/profile";
import { HousingProfilesProvider, useHousingProfiles } from "./housing-profiles";
import type { Profile } from "./onboarding/profile";

type Session = ReturnType<typeof useProfile>;
const Account = createContext<(Session & { pendingListing: React.RefObject<string> }) | null>(null);

function SessionScope({ session, children }: { session: Session; children: ReactNode }) {
  const pendingListing = useRef("");
  const prefs = session.profile?.preferences;
  return <Account.Provider value={{ ...session, pendingListing }}>
    <HousingProfilesProvider accountId={session.profile?.userId ?? null}>
      <LibraryProvider owner={session.profile?.userId}>
        <SessionHousingScope preferences={prefs}><ViewingPreviewProvider>{children}</ViewingPreviewProvider></SessionHousingScope>
      </LibraryProvider>
    </HousingProfilesProvider>
  </Account.Provider>;
}

function SessionHousingScope({ preferences, children }: { preferences: Profile["preferences"] | undefined; children: ReactNode }) {
  const { activeProfile } = useHousingProfiles();
  const weeklyBudget = activeProfile?.recommendationsEnabled
    ? activeProfile.weeklyBudget ?? undefined
    : preferences?.budget;
  return <FlatDemoProvider sharedBudget={preferences?.shareBudget ? weeklyBudget : undefined}
    hideBudget={!!preferences && !preferences.shareBudget} anonymous={preferences?.anonymous}>
    {children}
  </FlatDemoProvider>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useProfile();
  return <SessionScope key={session.profile?.userId ?? "guest"} session={session}>{children}</SessionScope>;
}

export function useAccount() {
  const account = useContext(Account);
  if (!account) throw new Error("Missing SessionProvider");
  return account;
}
