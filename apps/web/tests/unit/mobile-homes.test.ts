import { test, expect, vi, afterEach } from "vitest";
import { GET } from "@/app/api/mobile/homes/route";
import { loadListings } from "@/lib/server/listings";

vi.mock("@/lib/server/listings", () => ({ loadListings: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
const listing = {
  id: "d2d01f54-ab39-43d0-854e-b04097a5d018", name: "Fixture", area: "Example",
  rent: 123, bills: 4, weeks: 51, deposit: null, beds: 1, garden: false, move: "Now",
  source: "Amber", image: 0, imageUrl: "https://example.invalid/private", commute: "unknown",
  origin: "published_listing",
} as const;
const propertyId = "69df4f5e-80b6-4812-923e-187d2840b374";
test("mobile exposes only a reviewed public link and strips private or unsupported fields", async () => {
  vi.stubEnv("KRIBWISE_HOMES_DIRECTORY",JSON.stringify([{listingId:listing.id,propertyId,address:"restricted"}]));
  vi.mocked(loadListings).mockResolvedValue({mode:"published",verification:"available",listings:[listing,
    {...listing,id:"10100000-0000-4000-8000-000000000001"}]});
  for (const flag of ["0","1"]) {
    vi.stubEnv("KRIBWISE_HOMES_PASSPORT",flag);
    const result=await GET();
    const data=await result.json();
    expect(data.listings).toHaveLength(1);
    expect(data.listings[0].propertyId).toBe(flag==="1"?propertyId:null);
    expect(JSON.stringify(data)).not.toMatch(/private|restricted/);
    expect(result.headers.get("cache-control")).toBe("no-store");
  }
});
test("a missing feed cannot turn into sample advertising",async()=>{
  vi.stubEnv("KRIBWISE_HOMES_PASSPORT","0");
  vi.mocked(loadListings).mockResolvedValue({mode:"sample",listings:[]});
  expect((await GET()).status).toBe(503);
});
