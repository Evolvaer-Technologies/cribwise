import Link from "next/link";
import { ThemeSwitch } from "./theme-switch";

function Brand() {
  return <Link className="cw-brand" href="/">Cribwise</Link>;
}

export function SiteHeader({ active }: { active?: "houses" | "compare" | "group" | "budget" | "community" }) {
  return (
    <header className="cw-wrap cw-header">
      <Brand />
      <nav aria-label="Main navigation">
        <Link href="/houses" aria-current={active === "houses" ? "page" : undefined}>Houses</Link><Link href="/compare" aria-current={active === "compare" ? "page" : undefined}>Compare</Link>
        <Link href="/groups" aria-current={active === "group" ? "page" : undefined}>My group</Link><Link href="/budget" aria-current={active === "budget" ? "page" : undefined}>Budget</Link>
        <Link href="/community" aria-current={active === "community" ? "page" : undefined}>Community</Link>
      </nav>
      <ThemeSwitch />
      <Link href="/login">Log in</Link><Link className="cw-pill dark" href="/signup">Join free</Link>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer><div className="cw-wrap"><div><Brand /><p>Made for students.</p></div>
      <Link href="/onboarding">Preferences</Link><Link href="/how-it-works">How it works</Link><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link>
    </div></footer>
  );
}
