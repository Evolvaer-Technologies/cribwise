import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/pulse-media/complete/route";

const mocks = vi.hoisted(() => ({ download: vi.fn(), rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "fixture" } } }) },
    storage: { from: () => ({ download: mocks.download }) },
    rpc: mocks.rpc,
  }),
}));

const statusId = "10100000-0000-4000-8000-000000000001";
const mediaId = "10100000-0000-4000-8000-000000000002";
const path = [ "fixture",statusId,mediaId ].join("/") + ".jpg";
// Header fixture only. Full decoding belongs to the isolated transcoder.
const bytes = Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0]);
const digest = createHash("sha256").update(bytes).digest("hex");
const confirm = (objectKey: string, sha256 = digest) => POST(new Request("https://fixture.invalid", {
  method: "POST", headers: { Authorization: "Bearer fixture" },
  body: JSON.stringify({ statusId, mediaId, objectKey, sha256, size: bytes.length, mime: "image/jpeg" }),
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://fixture.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","fixture");
  mocks.download.mockResolvedValue({data:new Blob([bytes])});
  mocks.rpc.mockResolvedValue({error:null});
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("confirms only the prepared account, status, media path and digest", async () => {
  expect((await confirm(path.replace(mediaId,statusId))).status).toBe(403);
  expect((await confirm("other/"+path)).status).toBe(403);
  expect(mocks.download).not.toHaveBeenCalled();
  expect((await confirm(path,"0".repeat(64))).status).toBe(422);
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect((await confirm(path)).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledOnce();
});
