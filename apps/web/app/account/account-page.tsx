import { AccountFrame } from "./account-frame";
import Link from "next/link";
import { AccountForm, GuestWarning } from "./account-form";

export type AccountProps = { searchParams: Promise<{ invite?: string; mode?: string }> };

export function accountUrl(login: boolean, invite?: string) {
  const params = new URLSearchParams();
  if (!login) params.set("mode", "signup");
  if (typeof invite === "string" && invite) params.set("invite", invite);
  return params.size ? "/login?" + params : "/login";
}

export function AccountPage({ login, invite, resumeSetup }: { login: boolean; invite?: string; resumeSetup?: boolean }) {
  const invitation = typeof invite === "string" && invite;
  const destination = invitation ? "/groups?invite=" + encodeURIComponent(invitation)
    : login && !resumeSetup ? "/groups?private=1" : "/onboarding";
  const resuming = login && destination === "/onboarding";
  return (
    <AccountFrame>
      <AccountForm key={login ? destination : "signup"} login={login} destination={destination}>
        <div className="signup-heading">
          <h1 id="signup-title">{login ? "Welcome back" : "Create your account"}</h1>
          {invitation ? <p>{login ? "Log in" : "Sign up"} to review your invitation.</p>
            : <p className="signup-intro">{resuming ? "Log in to continue setting up your account." : login ? "Pick up where you left off with your shortlist." : "Choose the role that fits you."}</p>}
        </div>
        {login ? <nav aria-label="Account access">
          <Link scroll={false} href={resuming ? "/login?mode=onboarding" : accountUrl(true, invite)} aria-current="page">Log in</Link>
          <Link scroll={false} href={accountUrl(false, invite)}>Sign up</Link>
        </nav> : <p className="signup-switch">
          Already a member? <Link scroll={false} href={accountUrl(true, invite)}>Log in</Link>
        </p>}
        <GuestWarning />
      </AccountForm>
      {!login && <p className="signup-legal">By signing up, you agree to our <Link href="/terms">Terms</Link>. See our <Link href="/privacy">Privacy Policy</Link>.</p>}
    </AccountFrame>
  );
}
