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
  if (
    !message.body ||
    message.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    throw new InvalidInput(400);
  return readLimited(message,max,signal);
}

// Provider APIs may omit the media type. Keep the strict check above for client requests.
export function boundedProviderJson(response:Response,max:number,signal:AbortSignal) {
  return readLimited(response,max,signal);
}

async function readLimited(message: Request | Response,max:number,signal:AbortSignal):Promise<unknown> {
  if(!message.body) throw new InvalidInput(400);
  if(Number(message.headers.get("content-length"))>max) {
    void message.body.cancel().catch(()=>{});
    throw new InvalidInput(413);
  }
  const reader = message.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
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
