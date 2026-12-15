import Link from "next/link";
import { ThemeSwitch } from "./theme-switch";

function Brand() {
  return <Link className="cw-brand" href="/">Cribwise</Link>;
}

export function SiteHeader({ compare = false, group = false }: { compare?: boolean; group?: boolean }) {
  return (
    <header className="cw-wrap cw-header">
      <Brand />
      <nav aria-label="Main navigation">
        <Link href="/houses">Houses</Link><Link href="/compare" aria-current={compare ? "page" : undefined}>Compare</Link>
        <Link href="/groups" aria-current={group ? "page" : undefined}>My group</Link><Link href="/#budget">Budget</Link>
      </nav>
      <ThemeSwitch />
      <Link href="/groups?private=1">Log in</Link><Link className="cw-pill dark" href="/groups?private=1">Join free</Link>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer><div className="cw-wrap"><div><Brand /><p>Made for students.</p></div>
      <Link href="/how-it-works">How it works</Link><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link>
    </div></footer>
  );
}
