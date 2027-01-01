import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/pulse-media/[mediaId]/route";

const fixture = vi.hoisted(() => ({ read: vi.fn(), sign: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: fixture.read,
    }),
    storage: { from: () => ({ createSignedUrl: fixture.sign }) },
  }),
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.useFakeTimers();
  fixture.sign.mockResolvedValue({ data: { signedUrl: "https://fixture.invalid/processed" } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function play(seconds: number, key: string | null) {
  fixture.read.mockResolvedValueOnce({ data: { expires_at: new Date(Date.now()+seconds*1000).toISOString() } })
    .mockResolvedValueOnce({ data: {
      upload_state: "processed", processing_state: "processed",
      object_key: "private-original", processed_object_key: key,
    } });
  return GET(new Request("https://fixture.invalid/media?status=example"),
    { params: Promise.resolve({ mediaId: "photo" }) });
}

it.each([[10, 9], [500, 60]])("bounds playback for %i seconds remaining", async (seconds, ttl) => {
  const response = await play(seconds, "processed");
  expect(response.status).toBe(302);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(fixture.sign).toHaveBeenCalledWith("processed", ttl);
});
it.each([[-1, "processed"], [1, "processed"], [60, null]] as const)(
  "denies expired or missing derivatives (%s, %s)", async (seconds, key) => {
    expect((await play(seconds, key)).status).toBe(404);
    expect(fixture.sign).not.toHaveBeenCalled();
  });
