import Link from "next/link";
import { ThemeSwitch } from "../theme-switch";
import { AccountForm, GuestWarning } from "./account-form";
import "./account.css";

export type AccountProps = { searchParams: Promise<{ invite?: string; mode?: string }> };

export function accountUrl(login: boolean, invite?: string) {
  const params = new URLSearchParams();
  if (!login) params.set("mode", "signup");
  if (typeof invite === "string" && invite) params.set("invite", invite);
  return params.size ? "/login?" + params : "/login";
}

export function AccountPage({ login, invite }: { login: boolean; invite?: string }) {
  const invitation = typeof invite === "string" && invite;
  const destination = invitation ? "/groups?invite=" + encodeURIComponent(invitation)
    : login ? "/groups?private=1" : "/onboarding";
  return (
    <div className="signup">
      <section className="signup-panel" aria-labelledby="signup-title">
        <div className="signup-top">
          <Link href="/" className="signup-brand display">Kribwise</Link>
          <ThemeSwitch />
        </div>
        <nav aria-label="Account access">
          <Link scroll={false} href={accountUrl(true, invite)} aria-current={login ? "page" : undefined}>Log in</Link>
          <Link scroll={false} href={accountUrl(false, invite)} aria-current={!login ? "page" : undefined}>Sign up</Link>
        </nav>
        <h1 id="signup-title">{login ? "Welcome back" : "Create your account"}</h1>
        {invitation && <p>{login ? "Log in" : "Sign up"} to accept your group invitation.</p>}
        <GuestWarning />
        <AccountForm key={login ? "login" : "signup"} login={login} destination={destination} />
        {!login && <p>By signing up, you agree to our <Link href="/terms">Terms</Link>. See our <Link href="/privacy">Privacy Policy</Link>.</p>}
      </section>
    </div>
  );
}
