import { extractListing } from "../../../lib/server/extract-listing";
import { fetchListingHtml } from "../../../lib/server/safe-listing-fetch";
import { listingUrl } from "../../../lib/server/listing-destination";
import { deadline, failure, ImportError } from "../../../lib/server/import-errors";
import { checkQuota, withImportSlot } from "../../../lib/server/import-limit";

export const runtime = "nodejs";
const maxBytes = 2000;

async function readUrl(request: Request, signal: AbortSignal) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new ImportError("body_too_large");
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
    !request.body
  )
    throw new ImportError("invalid_request");
  const reader = request.body.getReader();
  const buffer = Buffer.alloc(maxBytes);
  let used = 0;
  try {
    for (;;) {
      const { done, value } = await deadline(reader.read(), signal);
      if (done) break;
      if (value.byteLength > maxBytes - used) throw new ImportError("body_too_large");
      buffer.set(value, used);
      used += value.byteLength;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  let input;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, used)));
  } catch {
    throw new ImportError("invalid_request");
  }
  if (!input || typeof input.url !== "string" || Object.keys(input).length !== 1)
    throw new ImportError("invalid_request");
  return listingUrl(input.url).href;
}

export async function POST(request: Request) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
  const started = performance.now();
  try {
    const url = await readUrl(request, signal);
    return await withImportSlot(async () => {
      await checkQuota(signal);
      const { html, sourceUrl } = await fetchListingHtml(url, signal);
      const { ambiguous, price, ...fields } = extractListing(html, sourceUrl);
      if (signal.aborted || performance.now() - started >= 12000) throw new ImportError("timeout");
      const preview = { sourceUrl, fields, price, verified: false };
      if (ambiguous) return failure("ambiguous_extraction", preview);
      if (
        !price &&
        !Object.entries(fields).some(
          ([key, v]) => key !== "name" && v !== undefined && (!Array.isArray(v) || v.length),
        )
      )
        return failure("missing_information");
      return Response.json(preview, { headers: { "Cache-Control": "no-store" } });
    });
  } catch (error) {
    return failure(
      signal.aborted ? "timeout" : error instanceof ImportError ? error.code : "provider_unavailable",
    );
  }
}
