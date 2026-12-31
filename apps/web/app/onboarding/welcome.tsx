import Image from "next/image";
import Link from "next/link";

export function Welcome({ living }: { living: boolean }) {
  const goals = [
    { name: "Discover", photo: "plan-houses", text: "Find homes in my budget", href: "/onboarding?step=1" },
    { name: "Community", photo: "plan-community", text: "Ask locals about an area", href: "/community" },
    { name: "Living", photo: "moving-day", text: living ? "Manage my home and bills" : "My Home is unavailable. View my profile", href: living ? "/my-home" : "/profile" },
  ];
  return <div className="setup setup-welcome">
    <div className="welcome-inner">
      <div className="welcome-top">
        <Link href="/" className="display"><Image src="/kribwise-logo.png" alt="" width={32} height={32} />Kribwise</Link>
        <Link href="/houses">Skip to Homes <span aria-hidden="true">→</span></Link>
      </div>
      <h1 className="display">What brings you to <span>Kribwise?</span></h1>
      <p>Pick a starting point. You can switch anytime.</p>
      <nav aria-label="Choose where to start" className="welcome-goals">
        {goals.map(({ name, photo, text, href }) => (
          <Link key={name} href={href} prefetch={false}>
            <span className="welcome-photo">
              <Image src={`/landing/${photo}.webp`} alt="" fill sizes="(max-width: 720px) 25vw, (max-width: 1100px) 32vw, 340px" />
            </span>
            <span className="welcome-copy"><strong className="display">{name}</strong>{text}</span>
            <span className="welcome-arrow" aria-hidden="true">↗</span>
          </Link>
        ))}
      </nav>
      <nav className="welcome-tools" aria-label="Shortcuts">
        <Link href="/create"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/></svg>Compare homes</Link>
        <Link href="/groups"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0m0-17a4 4 0 0 1 0 8m2 3q4 1 4 6"/></svg>Groups</Link>
      </nav>
    </div>
  </div>;
}
