export const dynamic = "force-dynamic";

export function GET() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  const headers = { "Cache-Control": "private, no-store" };
  if (process.env.KRIBWISE_ENV !== "staging" || !sha || !/^[a-f0-9]{40}$/.test(sha))
    return new Response(null, { status: 404, headers });
  return new Response(null, { status: 204, headers: { ...headers, "X-Kribwise-Revision": sha } });
}
