import Image from "next/image";
import Link from "next/link";
import { ThemeSwitch } from "../theme-switch";
import { AccountForm, GuestWarning } from "./account-form";
import "./account.css";

export type AccountProps = { searchParams: Promise<{ invite?: string }> };

export function AccountPage({ mode, invite }: { mode: "login" | "signup"; invite?: string }) {
  const login = mode === "login";
  const query = typeof invite === "string" && invite ? `?invite=${encodeURIComponent(invite)}` : "";
  const destination = query ? "/groups" + query : login ? "/groups?private=1" : "/onboarding";
  const action = login ? "Log in" : "Sign up";
  return (
    <div className={login ? "signup" : "signup signup-new"}>
      <div className="signup-intro">
        <Link href="/" className="signup-brand display">Kribwise</Link>
        <p className="display">{login ? <>Back to the hunt.<br />Back to your<br />housemates.</> : <>Your house hunt,<br /><em>together.</em></>}</p>
        {!login && <div className="signup-description">Save your budget, choose your areas and invite your housemates to vote.</div>}
        <Image src="/landing/housemates.png" alt="Four students comparing homes together over pizza"
          width={874} height={653} sizes="(max-width: 800px) 0px, 36vw" preload />
        <span>Free for students</span>
        {!login && <div className="signup-vote" aria-hidden="true">
          <div><b>M</b><b>J</b><b>P</b><b>S</b></div>
          <strong>4 votes. One home.</strong>
        </div>}
      </div>
      <section className="signup-panel" aria-labelledby="signup-title">
        <div className="signup-top">
          <span>{login ? "New to Kribwise?" : "Already joined?"}{" "}
            <Link href={(login ? "/signup" : "/login") + query}>{login ? "Join free" : "Log in"}</Link>
          </span>
          <ThemeSwitch />
        </div>
        {!login && <div className="signup-kicker">Join Kribwise</div>}
        <h1 id="signup-title">{login ? "Welcome back" : "Create your account"}</h1>
        <p>{query ? `${action} to accept your group invitation.` :
          login ? "Log in to pick up where you left off." : "Free for students. No card needed."}</p>
        {!login && <p className="signup-policies">By creating an account you agree to our <Link href="/terms">Terms of service</Link>. Read our <Link href="/privacy">Privacy policy</Link> to learn how we use your data.</p>}
        <GuestWarning />
        <AccountForm login={login} destination={destination} />
      </section>
    </div>
  );
}
