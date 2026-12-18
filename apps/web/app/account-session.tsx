"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";
import { LibraryProvider } from "./library";
import { FlatDemoProvider } from "./flat-demo";
import { useProfile } from "./onboarding/profile";

type Session = ReturnType<typeof useProfile>;
const Account = createContext<(Session & { pendingListing: React.RefObject<string> }) | null>(null);

function SessionScope({ session, children }: { session: Session; children: ReactNode }) {
  const pendingListing = useRef("");
  const prefs = session.profile?.preferences;
  return <Account.Provider value={{ ...session, pendingListing }}>
    <LibraryProvider owner={session.profile?.userId}>
      <FlatDemoProvider sharedBudget={prefs?.shareBudget ? prefs.budget : undefined}
        hideBudget={!!prefs && !prefs.shareBudget} anonymous={prefs?.anonymous}>
        {children}
      </FlatDemoProvider>
    </LibraryProvider>
  </Account.Provider>;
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
