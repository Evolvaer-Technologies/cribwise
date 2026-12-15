import Image from "next/image";
import Link from "next/link";
import { ThemeSwitch } from "../theme-switch";
import { AccountForm } from "./account-form";
import "./account.css";

export type AccountProps = { searchParams: Promise<{ invite?: string }> };

export function AccountPage({ mode, invite }: { mode: "login" | "signup"; invite?: string }) {
  const login = mode === "login";
  const query = typeof invite === "string" && invite ? `?invite=${encodeURIComponent(invite)}` : "";
  const destination = query ? "/groups" + query : login ? "/groups?private=1" : "/onboarding";
  const action = login ? "Log in" : "Sign up";
  return (
    <div className="signup">
      <div className="signup-intro">
        <Link href="/" className="signup-brand display">Cribwise</Link>
        <p className="display">{login ? <>Back to the hunt.<br />Back to your<br />housemates.</> : <>Find the house.<br />Split the bills.<br />Skip the drama.</>}</p>
        <Image src="/landing/housemates.png" alt="Four students comparing homes together over pizza"
          width={874} height={653} sizes="(max-width: 800px) 0px, 36vw" preload />
        <span>Free for students</span>
      </div>
      <section className="signup-panel" aria-labelledby="signup-title">
        <div className="signup-top">
          <span>{login ? "New to Cribwise?" : "Already joined?"}{" "}
            <Link href={(login ? "/signup" : "/login") + query}>{login ? "Join free" : "Log in"}</Link>
          </span>
          <ThemeSwitch />
        </div>
        <h1 id="signup-title">{login ? "Welcome back" : "Create your account"}</h1>
        <p>{query ? `${action} to accept your group invitation.` :
          login ? "Log in to pick up where you left off." : "Takes a minute. No card needed."}</p>
        <AccountForm login={login} destination={destination} />
      </section>
    </div>
  );
}
