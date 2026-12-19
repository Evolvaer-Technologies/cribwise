export class Temporary extends Error {}
export async function readJson(response: Response, cap: number, signal: AbortSignal): Promise<unknown> {
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > cap ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  ) {
    void response.body?.cancel().catch(() => {});
    if (response.status >= 500 || response.status === 408) throw new Temporary();
    throw Error();
  }
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const buffer = new Uint8Array(cap);
    let n = 0;
    while (true) {
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) break;
      if (n + part.value.length > cap) throw Error();
      buffer.set(part.value, n);
      n += part.value.length;
    }
    const json = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(buffer.subarray(0, n)));
    return json;
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
