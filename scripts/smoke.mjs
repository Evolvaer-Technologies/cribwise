// Anonymous GETs only. Never print the target, response bodies or request errors.
const target = process.env.KW_SMOKE_ORIGIN;
let origin;
try {
  const url = new URL(target);
  const local = url.origin === "http://127.0.0.1:34821";
  if ((!local && url.protocol !== "https:") || ![url.origin, url.origin + "/"].includes(target)) {
    throw new Error();
  }
  origin = url.origin;
} catch {
  console.error("Set KW_SMOKE_ORIGIN to a bare HTTPS deployment origin or the local Playwright server.");
  process.exit(2);
}

const api = "/api/public/comparisons/";
const checks = [
  ["/", 200, "Kribwise"],
  ["/login", 200, "Welcome back"],
  ["/c/demo", 200, "Sample comparison"],
  [api + "demo", 200, data => data.origin === "demo" && data.publicId === "demo" && data.options.length === 2],
  [api + "kw107-missing", 404, data => data.error === "Comparison unavailable"],
];

for (const [path, expected, verify] of checks) {
  try {
    const response = await fetch(origin + path, {
      redirect: "error", signal: AbortSignal.timeout(10000), cache: "no-store",
    });
    const type = response.headers.get("content-type") ?? "";
    const ok = response.status === expected && (typeof verify === "string"
      ? type.includes("text/html") && (await response.text()).includes(verify)
      : type.includes("application/json") && verify(await response.json()));
    if (!ok) throw new Error();
    console.log("PASS", path, expected);
  } catch {
    console.error("FAIL", path, "Check deployment access, status and content.");
    process.exitCode = 1;
  }
}
