export const failures = {
  invalid_request: [400, "Send one listing link in JSON."],
  body_too_large: [413, "The listing request is too large."],
  invalid_url: [400, "Enter a valid public HTTP or HTTPS listing link."],
  unsupported_destination: [422, "This address cannot be used for a public listing preview."],
  rate_limited: [429, "Too many listing requests. Try again shortly."],
  provider_unavailable: [502, "The listing website did not provide a readable public page."],
  import_unavailable: [503, "Listing previews are temporarily unavailable."],
  timeout: [504, "The listing preview took too long."],
  unsupported_content: [415, "This page is not a supported HTML listing or is too large."],
  ambiguous_extraction: [422, "The advertised rent is unclear. Check the price and period."],
  missing_information: [
    422,
    "No usable property information was found. The page may require JavaScript.",
  ],
} as const;

export class ImportError extends Error {
  constructor(readonly code: keyof typeof failures) {
    super(failures[code][1]);
  }
}

export function failure(code: keyof typeof failures, partial = {}) {
  const [status, message] = failures[code];
  return Response.json(
    { code, error: message + " You can still enter details manually.", ...partial },
    {
      status,
      headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "60" } : {}) },
    },
  );
}

// Abort waits even when the underlying API (notably OS DNS) has no cancellation method.
export function deadline<T>(task: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const expired = () => reject(new ImportError("timeout"));
    if (signal.aborted) expired();
    else signal.addEventListener("abort", expired, { once: true });
    task.then(resolve, reject).finally(() => signal.removeEventListener("abort", expired));
  });
}
