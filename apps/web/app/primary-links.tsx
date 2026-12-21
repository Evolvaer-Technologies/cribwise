import Link from "next/link";

const destinations = [
  ["houses", "/houses", "Homes"],
  ["compare", "/compare", "Compare"],
  ["community", "/community", "Community"],
  ["budget", "/budget", "Budget"],
  ["group", "/groups", "Groups"],
  ["private", "/groups?private=1", "Private groups"],
  ["notifications", "/notifications", "Alerts"],
  ["pricing", "/pricing", "Plans"],
  ["account", "/profile", "Account"],
] as const;

export type Destination = typeof destinations[number][0];

export function PrimaryLinks({ active }: { active?: Destination }) {
  return destinations.map(([key, href, label]) =>
    <Link key={key} href={href} aria-current={active === key ? "page" : undefined}>{label}</Link>);
}
