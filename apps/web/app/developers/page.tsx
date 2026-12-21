import { SiteHeader, SiteFooter } from "../site-frame";
import { Portal } from "./portal";
import "../landing.css";
import "../relocation/relocation.css";

export const metadata = { title: "Developer portal", robots: { index: false } };
export default function Developers() {
  return <div className="landing cw-home">
    <SiteHeader active="account" />
    <main className="relocation">
      <h1>Intelligence API</h1>
      <p>Use a sandbox key with <code>/api/sandbox/v1</code> for synthetic data. Live access at <code>/api/v1</code> requires a licence.</p>
      <nav><a href="/openapi-v1.json">OpenAPI 1.1.0</a><a download href="/kribwise-example.mjs">Node.js example</a></nav>
      <details><summary>Make your first request</summary>
        <p>Set KW_ORIGIN to the service origin and KW_SANDBOX_KEY in your server environment. Run <code>node kribwise-example.mjs</code>.</p>
        <p>Send a bearer token and a unique UUID in Idempotency-Key. GET /rents returns public references.
          Use GET /properties, /locations or /community with the reference appended. POST to /true-cost or /decisions
          with the reference appended and JSON inputs in GBP pence. Monthly extras must fall between the supplied bounds.</p>
        <p>Missing or withheld observations return 404. Keep attribution with derived values and honour the shortest retention period and earliest expiry.</p>
      </details>
      <details><summary>Versions and migration</summary>
        <p>Version 1.1 keeps the v1 rent routes and adds opt-in product scopes. Existing keys retain their original permissions.
          Request new scopes under your commercial agreement, test in the sandbox and rotate credentials before switching.</p>
        <p>Clients should ignore unknown response fields. Breaking changes use a new major URL.
          Planned retirements have a minimum 90-day migration window. Rights withdrawal and urgent security restrictions can take effect immediately.</p>
      </details>
      <Portal />
    </main>
    <SiteFooter />
  </div>;
}
