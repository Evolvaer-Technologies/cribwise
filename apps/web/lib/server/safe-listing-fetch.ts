import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { deadline, ImportError } from "./import-errors";
import { listingUrl, publicAddress } from "./listing-destination";

const maxHtmlBytes = 1_000_000;
let resolving = 0;

async function fetchOne(
  url: URL,
  signal: AbortSignal,
): Promise<{ html: string } | { redirect: string }> {
  signal.throwIfAborted();
  // Keep timed-out OS lookups counted until they really settle.
  if (resolving >= 4) throw new ImportError("rate_limited");
  resolving++;
  const addresses = await deadline(
    lookup(url.hostname, { all: true }).finally(() => {
      resolving--;
    }),
    signal,
  );
  if (!addresses.length) throw new ImportError("provider_unavailable");
  if (addresses.some(({ address }) => !publicAddress(address)))
    throw new ImportError("unsupported_destination");
  const pinned = addresses[0];
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const request = send(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "Accept-Encoding": "identity",
          "User-Agent": "KribwiseListingPreview/1.0",
        },
        lookup: (_host, options, callback) => {
          if (options.all) callback(null, [pinned]);
          else callback(null, pinned.address, pinned.family);
        },
      },
      (response) => {
        response.on("error", reject);
        const status = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
          resolve({ redirect: response.headers.location });
          response.destroy();
          return;
        }
        const mime = response.headers["content-type"]?.split(";")[0].trim().toLowerCase();
        if (
          status !== 200 ||
          !["text/html", "application/xhtml+xml"].includes(mime ?? "") ||
          Number(response.headers["content-length"]) > maxHtmlBytes ||
          (response.headers["content-encoding"] ?? "identity") !== "identity"
        ) {
          reject(new ImportError(status === 200 ? "unsupported_content" : "provider_unavailable"));
          response.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxHtmlBytes) {
            reject(new ImportError("unsupported_content"));
            response.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    request.setTimeout(8000, () => request.destroy(new ImportError("timeout")));
    request.on("error", reject);
    request.end();
  });
}

export async function fetchListingHtml(input: string, signal = AbortSignal.timeout(12000)) {
  let url = listingUrl(input);
  for (let hop = 0; hop <= 3; hop++) {
    const result = await fetchOne(url, signal);
    if ("html" in result) return { html: result.html, sourceUrl: url.href };
    if (hop === 3) break;
    url = listingUrl(result.redirect, url);
  }
  throw new ImportError("provider_unavailable");
}
