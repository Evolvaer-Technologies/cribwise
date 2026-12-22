// Only bounded dimensions leave the process. Never pass a request, error or caller object to the sink.
const services = ["framework", "catalogue", "api", "sandbox", "ai"] as const;
type Service = typeof services[number];
let second = -1;
let sent = 0;
export function observe(service: Service, status: number, elapsed?: number, reserved?: number, estimated?: number) {
  try {
    if (!services.includes(service) || !Number.isInteger(status) || status < 100 || status > 599) return;
    const now = Date.now();
    if (second !== Math.floor(now / 1000)) {
      second = Math.floor(now / 1000);
      sent = 0;
    }
    // Keep AI reservation accounting independent of unauthenticated traffic.
    if (service !== "ai" && ++sent > 250) return;
    const amount = (n?: number) => Number.isSafeInteger(n) && n! >= 0 ? n : null;
    const line = JSON.stringify({
      event: "kw.operation.v1", time: now, service, status,
      latencyMs: typeof elapsed === "number" && Number.isFinite(elapsed)
        ? Math.max(0, Math.min(3600000, Math.round(elapsed))) : null,
      reservedNanoUsd: service === "ai" ? amount(reserved) : null,
      estimatedNanoUsd: service === "ai" ? amount(estimated) : null,
    });
    if (status >= 500) console.error(line);
    else console.info(line);
  } catch { /* A broken sink cannot change request or billing outcomes. */ }
}
