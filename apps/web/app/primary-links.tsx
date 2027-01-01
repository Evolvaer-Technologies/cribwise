import { previewEnabled as viewingPreview } from "./viewings/model";
import { pulseDiscoveryEnabled } from "./pulse-flags";
import { useExperience } from "./account/role";
import { useInboxUnread } from "./viewings/preview";
import Link from "next/link";

const destinations = [
  ["houses", "/houses", "Homes"],
  ["pulse", "/pulse", "Pulse"],
  ["compare", "/compare", "Compare"],
  ["community", "/community", "Community"],
  ["viewings", "/viewings", "Messages & viewings · Preview"],
] as const;

const more = [
  ["budget", "/budget", "Budget"],
  ["guide", "/how-it-works", "How it works"],
  ["pricing", "/pricing", "Plans"],
] as const;

const memberDestinations = [
  ["saved", "/saved", "Saved"],
  ["comparisons", "/my-comparisons", "My comparisons"],
  ["living", "/my-home", "My Home"],
  ["group", "/groups", "Groups"],
  ["private", "/groups?private=1", "Private groups"],
  ["notifications", "/notifications", "Notifications"],
  ["account", "/profile", "Profile & preferences"],
] as const;

export type Destination = typeof more[number][0] | typeof destinations[number][0] | typeof memberDestinations[number][0];

export function PrimaryLinks({ active, signedIn }: { active?: Destination; signedIn: boolean }) {
  const role = useExperience();
  const count = useInboxUnread();
  const badge = count > 0 && <b className="inbox-count" aria-hidden="true">{count>99 ? "99+" : count}</b>;
  const inboxLabel = count ? `Messages & viewings · Preview · ${count} unread` : undefined;
  if (signedIn && role !== "renter") return <>
    <Link href="/">Home</Link>
    <Link href="/houses">Listings</Link>
    {pulseDiscoveryEnabled && <Link href="/pulse" aria-current={active==="pulse"?"page":undefined}>Pulse</Link>}
    <Link href="/community">Community</Link>
    {viewingPreview && <Link aria-label={inboxLabel} href="/viewings" aria-current={active==="viewings"?"page":undefined}>Messages &amp; viewings · Preview{badge}</Link>}
    <Link href="/notifications">Notifications</Link>
    <Link href="/profile">Profile</Link>
  </>;
  function renderLinks(items: readonly (readonly [Destination, string, string])[]) {
    return items.map(([key, href, label]) =>
      <Link aria-label={key==="viewings" ? inboxLabel : undefined} key={key} href={href} aria-current={active === key ? "page" : undefined}>{label}{key==="viewings" && badge}</Link>);
  }
  const personal = memberDestinations.filter(([key]) =>
    key !== "living" || process.env.NEXT_PUBLIC_LIVING_ENABLED === "true");
  return <>
    {renderLinks(destinations.filter(([key]) =>
      (key !== "pulse" || pulseDiscoveryEnabled) && (key !== "viewings" || (signedIn && viewingPreview))))}
    {signedIn && <details name="cw-sections" open={personal.some(([key]) => key === active)}>
      <summary>My space</summary>
      {renderLinks(personal)}
    </details>}
    <details name="cw-sections" open={more.some(([key]) => key === active)}>
      <summary>More</summary>
      {renderLinks(more)}
    </details>
  </>;
}
