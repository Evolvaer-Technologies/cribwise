import Link from "next/link";

export default function HomeUnavailable() {
  return <section className="living-panel living-welcome">
    <h2>My Home is unavailable</h2>
    <p>You can still browse homes and compare your options.</p>
    <div className="living-actions">
      <Link href="/houses">Browse homes</Link>
      <Link href="/compare">Compare homes</Link>
    </div>
  </section>;
}
