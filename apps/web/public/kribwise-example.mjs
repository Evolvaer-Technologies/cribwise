// Node.js 22+. Synthetic data only. Never put an API key in browser code.
import { randomUUID } from "node:crypto";
const key = process.env.KW_SANDBOX_KEY;
const url = new URL(process.env.KW_ORIGIN);
if (!/^kw_test_[a-f0-9]{64}$/.test(key) ||
    (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname))) throw Error("Check sandbox configuration");
async function call(path, body) {
  const response = await fetch(new URL("/api/sandbox/v1/" + path, url), {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + key, "Idempotency-Key": randomUUID(), "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok || response.headers.get("x-kribwise-sandbox") !== "true") throw Error("Sandbox HTTP " + response.status);
  return response.json();
}
const { data: [home] } = await call("rents?limit=1");
for (const product of ["properties", "locations", "community"]) console.log(await call(product + "/" + home.reference));
console.log(await call("true-cost/" + home.reference, { lowMinor: 10000, monthlyExtrasMinor: 15000, highMinor: 20000 }));
console.log(await call("decisions/" + home.reference, { maxMonthlyRentMinor: 80000, minimumBedrooms: 1, garden: "preferred" }));
