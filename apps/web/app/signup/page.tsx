import Image from "next/image";
import Link from "next/link";
import { ThemeSwitch } from "../theme-switch";
import { SignupForm } from "./signup-form";
import "./signup.css";

export const metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <div className="signup">
      <div className="signup-intro">
        <Link href="/" className="signup-brand display">Cribwise</Link>
        <p className="display">Find the house.<br />Split the bills.<br />Skip the drama.</p>
        <Image src="/landing/housemates.png" alt="Four students comparing homes together over pizza"
          width={874} height={653} sizes="(max-width: 800px) 0px, 36vw" preload />
        <span>Free for students</span>
      </div>
      <section className="signup-panel" aria-labelledby="signup-title">
        <div className="signup-top">
          <span>Already joined? <Link href="/groups?private=1">Log in</Link></span>
          <ThemeSwitch />
        </div>
        <h1 id="signup-title">Create your account</h1>
        <p>Takes a minute. No card needed.</p>
        <SignupForm />
      </section>
    </div>
  );
}
