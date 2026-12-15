import Link from "next/link";

export const metadata = { title: "How it works" };

export default function HowItWorks() {
  return (
    <section className="content">
      <h1>How it works</h1>
      <ol className="steps">
        <li><strong>Add two or more listings.</strong> Paste a public listing link or enter the details yourself.</li>
        <li><strong>Check the facts.</strong> Confirm details such as rent, bills and contract length.</li>
        <li><strong>Compare side by side.</strong> See what each place offers and which details are missing.</li>
        <li><strong>Ask people you trust.</strong> Copy a saved comparison into a private group to discuss it with friends. Your own choice stays private.</li>
      </ol>
      <Link className="button" href="/c/demo">View a sample comparison</Link>
    </section>
  );
}
