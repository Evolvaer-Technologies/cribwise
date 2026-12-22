import { boundedProviderJson } from "./ai/input";
import { lstat, mkdir, open, readdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deadline, ImportError } from "./import-errors";

export const capacity = 30;
let active = 0;
export async function withImportSlot<T>(run: () => Promise<T>) {
  if (active >= 4) throw new ImportError("rate_limited");
  active++;
  try {
    return await run();
  } finally {
    active--;
  }
}

export async function diskQuota(directory: string, minute: number) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid()))
    throw new ImportError("import_unavailable");
  // An exclusive create is the cross-process decision. Keep the previous minute for clock skew.
  const names = await readdir(directory);
  for (const name of names) {
    const match = /^kw-(\d+)-(\d+)$/.exec(name);
    if (match && Number(match[1]) < minute - 1) await unlink(join(directory, name)).catch(() => {});
  }
  const taken = new Set(names);
  for (let i = 0; i < capacity; i++) {
    const name = "kw-" + minute + "-" + i;
    if (taken.has(name)) continue;
    try {
      const file = await open(join(directory, name), "wx", 0o600);
      await file.close();
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  return false;
}

async function quota(signal: AbortSignal) {
  const minute = Math.floor(Date.now() / 60000);
  const endpoint = process.env.KRIBWISE_IMPORT_REDIS_URL;
  const token = process.env.KRIBWISE_IMPORT_REDIS_TOKEN;
  if (!endpoint && !token && (process.env.VERCEL || ["staging","production"].includes(process.env.KRIBWISE_ENV??"")))
    throw new ImportError("import_unavailable");
  if (!endpoint && !token)
    return diskQuota(
      process.env.KRIBWISE_IMPORT_DIR || join(tmpdir(), "kribwise-imports-" + process.getuid?.()),
      minute,
    );
  if (!endpoint || !token || new URL(endpoint).protocol !== "https:")
    throw new ImportError("import_unavailable");
  const response = await fetch(endpoint, {
    method: "POST",
    signal,
    redirect: "error",
    cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([
      "EVAL",
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],120) end; return n",
      1,
      "kw:imports:" + minute,
    ]),
  });
  if (!response.ok) throw new ImportError("import_unavailable");
  const { result } = await boundedProviderJson(response,4096,signal) as {result:number};
  if (!Number.isSafeInteger(result) || result < 1) throw new ImportError("import_unavailable");
  return result <= capacity;
}

export async function checkQuota(signal: AbortSignal) {
  try {
    if (!(await deadline(quota(signal), signal))) throw new ImportError("rate_limited");
  } catch (error) {
    if (signal.aborted) throw new ImportError("timeout");
    throw error instanceof ImportError ? error : new ImportError("import_unavailable");
  }
}
