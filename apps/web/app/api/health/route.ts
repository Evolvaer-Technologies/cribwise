import { observe } from "../../../lib/server/operations";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const start = performance.now();
  const environment = process.env.KRIBWISE_ENV ?? process.env.VERCEL_ENV ?? "development";
  const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const allowed = ["development","ci","preview","staging","production"].includes(environment);
  const body = {
    status: allowed ? "ok" : "unavailable",
    environment,
    revision: environment === "staging" || environment === "production" ? revision : null,
  };
  if (!allowed) observe("framework", 503);
  else observe("framework", 200, performance.now()-start);
  return Response.json(body, {
    status: allowed ? 200 : 503,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
