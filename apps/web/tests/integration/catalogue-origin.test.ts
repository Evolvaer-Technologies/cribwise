import { afterEach, expect, test, vi } from "vitest";
import { loadListings } from "@/lib/server/listings";

const observe = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/operations", () => ({ observe }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("synthetic staging rows cannot become published inputs even in a mixed feed", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const rows = [1, 2, 3].map(index => ({ id: "10100000-0000-4000-8000-00000000000" + index }));
  const live = {
    id: crypto.randomUUID(), name: "Published", rent: 120, bills: 0, weeks: 51,
    listing_url: "https://fixture.invalid/home", image_url: "https://fixture.invalid/image",
  };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(rows))
    .mockResolvedValueOnce(Response.json([...rows, live]))
    .mockResolvedValueOnce(Response.json([])));
  expect(await loadListings()).toEqual({ mode: "sample", listings: [] });
  expect((await loadListings()).listings).toEqual([
    expect.objectContaining({ id: live.id, origin: "published_listing" }),
  ]);
});

const listing = {
  id: "d2d01f54-ab39-43d0-854e-b04097a5d018", name: "Published", rent: 120, bills: 0, weeks: 51,
  listing_url: "https://fixture.invalid/home", image_url: "https://fixture.invalid/image",
};

function configure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "fixture");
}

test("verification lookup distinguishes verified and unverified listings", async () => {
  configure();
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json([listing]))
    .mockResolvedValueOnce(Response.json([listing.id.toUpperCase()])));
  const feed = await loadListings();
  expect(feed.mode).toBe("published");
  if (feed.mode !== "published") throw new Error("Expected published feed");
  expect(feed.verification).toBe("available");
  expect(feed.listings[0].verifiedContributor).toBe(true);
  expect(observe).not.toHaveBeenCalled();
});

test("an empty valid verification response means no verified listings", async () => {
  configure();
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json([listing]))
    .mockResolvedValueOnce(Response.json([])));
  const feed = await loadListings();
  expect(feed.mode).toBe("published");
  if (feed.mode !== "published") throw new Error("Expected published feed");
  expect(feed.verification).toBe("available");
  expect(feed.listings[0].verifiedContributor).toBe(false);
});

test.each([
  ["HTTP error", () => Promise.resolve(new Response(null, { status: 503 }))],
  ["network failure", () => Promise.reject(new Error("network"))],
  ["wrong shape", () => Promise.resolve(Response.json({ ids: [] }))],
  ["partially invalid list", () => Promise.resolve(Response.json([listing.id, "invalid"]))],
  ["invalid JSON", () => Promise.resolve(new Response("{", { headers: { "content-type": "application/json" } }))],
  ["wrong content type", () => Promise.resolve(new Response("[]", { headers: { "content-type": "text/plain" } }))],
  ["oversized response", () => Promise.resolve(Response.json(Array(3000).fill(listing.id)))],
])("%s leaves listings available but verification unknown", async (_case, response) => {
  configure();
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json([listing]))
    .mockImplementationOnce(response));
  const feed = await loadListings();
  expect(feed.mode).toBe("published");
  if (feed.mode !== "published") throw new Error("Expected published feed");
  expect(feed.verification).toBe("unavailable");
  expect(feed.listings).toHaveLength(1);
  expect(feed.listings[0].verifiedContributor).toBeUndefined();
  expect(observe).toHaveBeenCalledWith("catalogue", 503);
});

test("passport lookup scopes the public feed to one validated ID", async () => {
  configure();
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json([listing])).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch", fetcher);
  await loadListings("bad");
  expect(fetcher).not.toHaveBeenCalled();
  expect((await loadListings(listing.id)).listings[0].id).toBe(listing.id);
  const query = new URL(fetcher.mock.calls[0][0]).searchParams;
  expect(query.get("published")).toBe("eq.true");
  expect(query.get("id")).toBe("eq." + listing.id);
});
