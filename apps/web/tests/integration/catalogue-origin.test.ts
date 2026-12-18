import { afterEach, expect, test, vi } from "vitest";
import { loadListings } from "@/lib/server/listings";

afterEach(() => {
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
    .mockResolvedValueOnce(Response.json([...rows, live])));
  expect(await loadListings()).toEqual({ mode: "sample", listings: [] });
  expect((await loadListings()).listings).toEqual([
    expect.objectContaining({ id: live.id, origin: "published_listing" }),
  ]);
});
