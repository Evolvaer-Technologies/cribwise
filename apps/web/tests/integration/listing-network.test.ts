import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/extract/route";
import { fetchListingHtml } from "@/lib/server/safe-listing-fetch";
import { publicAddress } from "@/lib/server/listing-destination";
import { url } from "../fixtures";

const { lookup, send, quota } = vi.hoisted(() => ({ lookup: vi.fn(), send: vi.fn(), quota: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:http", () => ({ request: send }));
vi.mock("node:https", () => ({ request: send }));
vi.mock("@/lib/server/import-limit", async (original) => ({
  ...(await original<typeof import("@/lib/server/import-limit")>()),
  checkQuota: quota,
}));
const address = { address: "93.184.216.34", family: 4 };
const post = (link = url) =>
  POST(
    new Request("http://localhost/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: link }),
    }),
  );
function reply(statusCode = 200, headers: Record<string, string> = {}, body = ["<main>£140 pw</main>"]) {
  send.mockImplementationOnce((_url, options, callback) => {
    const response = Object.assign(Readable.from(body.map((s) => Buffer.from(s))), {
      statusCode,
      headers: { "content-type": "text/html", ...headers },
    });
    const request = Object.assign(new EventEmitter(), {
      setTimeout: vi.fn(),
      end: () => callback(response),
    });
    options.signal.addEventListener("abort", () => request.emit("error", Error("aborted")), {
      once: true,
    });
    return request;
  });
}
beforeEach(() => {
  lookup.mockReset().mockResolvedValue([address]);
  send.mockReset();
  quota.mockReset();
});
afterEach(() => vi.useRealTimers());
test.each([
  "127.0.0.1",
  "0.0.0.0",
  "10.4.0.1",
  "172.16.1.1",
  "192.168.0.1",
  "169.254.169.254",
  "168.63.129.16",
  "100.64.0.1",
  "198.18.1.2",
  "192.0.2.1",
  "224.0.0.1",
  "240.0.0.1",
  "::",
  "::1",
  "::ffff:127.0.0.1",
  "fc00::1",
  "fe80::1",
  "2001:db8::1",
  "2002::1",
  "3fff::1",
])("deny nonpublic destination %s", (ip) => {
  expect(publicAddress(ip)).toBe(false);
});
test("accept public IPv6 unicast", () => expect(publicAddress("2606:4700:4700::1111")).toBe(true));
test.each([
  "http://127.0.0.1",
  "http://[::1]",
  "https://host.local.",
  "https://host.example:9999",
  "https://name:pass@host.example",
  "ftp://host.example",
])("reject before DNS %#", async (link) => {
  expect((await post(link)).ok).toBe(false);
  expect(lookup).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});
test("refuse mixed DNS answers before connecting", async () => {
  lookup.mockResolvedValueOnce([address, { address: "10.0.0.1", family: 4 }]);
  expect(await (await post()).json()).toMatchObject({ code: "unsupported_destination" });
  expect(send).not.toHaveBeenCalled();
});
test("pins each validated address, follows relative redirects and strips fragments", async () => {
  reply(302, { location: "/new#photo" });
  reply();
  const result = await fetchListingHtml(url);
  expect(result.sourceUrl).toBe("https://fixture.example/new");
  expect(lookup).toHaveBeenCalledTimes(2);
  for (const [, options] of send.mock.calls) {
    const callback = vi.fn();
    options.lookup("fixture.example", { all: true }, callback);
    expect(callback).toHaveBeenCalledWith(null, [address]);
    expect(options.agent).toBe(false);
  }
});
test("redirect requires fresh public DNS", async () => {
  reply(301, { location: "https://second.example/room" });
  lookup.mockResolvedValueOnce([address]).mockResolvedValueOnce([{ address: "::1", family: 6 }]);
  expect(await (await post()).json()).toMatchObject({ code: "unsupported_destination" });
  expect(send).toHaveBeenCalledTimes(1);
});
test("at most three redirect hops", async () => {
  for (let i = 0; i < 4; i++) reply(302, { location: "/again" });
  expect((await post()).status).toBe(502);
  expect(send).toHaveBeenCalledTimes(4);
});
test.each([401, 403, 429, 503])("provider %i is not retried", async (status) => {
  reply(status);
  expect((await post()).status).toBe(502);
  expect(send).toHaveBeenCalledTimes(1);
});
test("reject misleading MIME type", async () => {
  reply(200, { "content-type": "text/htmlish" });
  expect((await post()).status).toBe(415);
});
test("cap response bytes across chunks", async () => {
  reply(200, {}, ["x".repeat(999999), "xx"]);
  expect((await post()).status).toBe(415);
});
test("total deadline interrupts DNS, including after redirects", async () => {
  const controller = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  try {
    reply(302, { location: "/next" });
    lookup.mockResolvedValueOnce([address]).mockImplementationOnce(async () => {
      controller.abort();
      return [address];
    });
    const response = await post();
    expect(AbortSignal.timeout).toHaveBeenCalledWith(12000);
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ code: "timeout" });
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    vi.restoreAllMocks();
  }
});
test("concurrent work rejects overflow and releases slots", async () => {
  const gate = Promise.withResolvers<void>();
  quota.mockReturnValue(gate.promise);
  const jobs = Array.from({ length: 4 }, () => {
    reply();
    return post();
  });
  await vi.waitFor(() => expect(quota).toHaveBeenCalledTimes(4));
  try {
    const busy = await post();
    expect(busy.status).toBe(429);
    expect(busy.headers.get("retry-after")).toBe("60");
  } finally {
    gate.resolve();
  }
  expect((await Promise.all(jobs)).map((r) => r.status)).toEqual([200, 200, 200, 200]);
  reply();
  expect((await post()).status).toBe(200);
});
test("a stalled request body is cancelled before any DNS lookup", async () => {
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream({
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://localhost/api/extract", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
    duplex: "half",
    signal: controller.signal,
  } as RequestInit);
  const pending = POST(request);
  controller.abort();
  const response = await pending;
  expect(response.status).toBe(504);
  expect(cancelled).toBe(true);
  expect(lookup).not.toHaveBeenCalled();
});
test("wrong request content type and oversized declared length stop before quota", async () => {
  const request = (headers: Record<string, string>) =>
    new Request("http://localhost/api/extract", {
      method: "POST",
      body: JSON.stringify({ url }),
      headers,
    });
  expect((await POST(request({ "content-type": "text/plain" }))).status).toBe(400);
  expect(
    (await POST(request({ "content-type": "application/json", "content-length": "4000" }))).status,
  ).toBe(413);
  expect(quota).not.toHaveBeenCalled();
});
test("an authenticated import uses the same quota before attempting DNS", async () => {
  const { ImportError } = await import("@/lib/server/import-errors");
  quota.mockRejectedValueOnce(new ImportError("rate_limited"));
  const response = await POST(
    new Request("http://localhost/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer fixture-only" },
      body: JSON.stringify({ url }),
    }),
  );
  expect(await response.json()).toMatchObject({ code: "rate_limited" });
  expect(lookup).not.toHaveBeenCalled();
});
