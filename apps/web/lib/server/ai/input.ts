import "server-only";

export class InvalidInput extends Error {
  constructor(readonly status: 400 | 413) {
    super("Invalid question");
  }
}

export async function boundedJson(
  message: Request | Response,
  max: number,
  signal: AbortSignal,
): Promise<unknown> {
  if (Number(message.headers.get("content-length")) > max) throw new InvalidInput(413);
  if (
    !message.body ||
    message.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    throw new InvalidInput(400);
  const reader = message.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const bytes = new Uint8Array(max);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (value.byteLength > max - size) throw new InvalidInput(413);
      bytes.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch (error) {
    signal.throwIfAborted();
    throw error instanceof InvalidInput ? error : new InvalidInput(400);
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
