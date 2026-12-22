import { AppState } from "react-native";
import { useEffect, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { authClient, settings } from "./api";

export const config = settings(process.env.EXPO_PUBLIC_SITE_ORIGIN,
  process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export const auth = config && authClient(config);
const key = "kribwise.refresh." + (config ? new URL(config.url).hostname : "disabled");

// Only a refresh credential survives a process restart. Serialize storage updates with logout.
let writes = Promise.resolve();
function persist(value?: string) {
  writes = writes.catch(() => {}).then(() => value
    ? SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY })
    : SecureStore.deleteItemAsync(key));
  return writes;
}

export function useAccount() {
  const ownerRef = useRef<string | undefined>(undefined);
  const operation = useRef(false);
  const [owner, setOwner] = useState<string>();
  const [busy, setBusy] = useState(!!auth);
  const [error, setError] = useState("");
  const [active, setActive] = useState(AppState.currentState !== "background");
  const [locked, setLocked] = useState(false);

  async function login(credentials?: { email: string; password: string }) {
    if (!auth || operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const refresh = credentials ? null : await SecureStore.getItemAsync(key);
      if (!credentials && !refresh) return;
      const result = credentials ? await auth.auth.signInWithPassword(credentials)
        : await auth.auth.refreshSession({ refresh_token: refresh! });
      const session = result.data.session;
      if (result.error || !session || session.user.is_anonymous) throw Error();
      await persist(session.refresh_token);
      ownerRef.current = session.user.id;
      setOwner(session.user.id);
    } catch {
      setOwner(undefined);
      setError("Unable to sign in. Check your details and connection, then try again.");
    } finally { operation.current = false; setBusy(false); }
  }

  async function logout() {
    if (operation.current) return;
    operation.current = true;
    ownerRef.current = undefined;
    setOwner(undefined);
    setBusy(true);
    setError("");
    auth?.auth.stopAutoRefresh();
    const cleared = persist();
    try {
      await cleared;
      setLocked(false);
    } catch {
      setLocked(true);
      setError("Secure storage could not be cleared. Retry before switching accounts.");
    }
    try {
      const result = await auth?.auth.signOut({ scope: "local" });
      if (result?.error) throw Error();
    } catch {
      setError("Remote sign-out could not be confirmed. Check your connection.");
    } finally { operation.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (!auth) return;
    const sub = auth.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" && ownerRef.current) {
        ownerRef.current = undefined;
        setOwner(undefined);
        void persist().catch(() => setLocked(true));
      }
      if (event === "TOKEN_REFRESHED" && session && session.user.id === ownerRef.current)
        void persist(session.refresh_token).catch(() => {
          ownerRef.current = undefined;
          setOwner(undefined);
          setLocked(true);
          setError("Secure storage unavailable. Clear this session to continue.");
        });
    });
    const state = AppState.addEventListener("change", next => setActive(next === "active"));
    void login();
    return () => { state.remove(); sub.data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!auth || !active || !owner) return;
    void auth.auth.startAutoRefresh();
    return () => { void auth?.auth.stopAutoRefresh(); };
  }, [owner, active]);
  return { owner, busy, error, login, logout, active, locked };
}
