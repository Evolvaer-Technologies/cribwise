import "server-only";
import { randomUUID } from "node:crypto";
import { mkdirSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AIConfig } from "./config";
import { boundedJson } from "./input";

export type Admission = "allowed" | "rate" | "budget";

// One atomic decision across both rolling windows and personal and global UTC spend limits.
// All keys share a hash tag for Redis Cluster.
const reserveScript = `
for i=1,2 do
  redis.call('ZREMRANGEBYSCORE',KEYS[i],'-inf',tonumber(ARGV[1])-60000)
  if redis.call('ZCARD',KEYS[i]) >= tonumber(ARGV[i+1]) then return 'rate' end
end
for i=3,5 do
  if tonumber(redis.call('GET',KEYS[i]) or '0') + tonumber(ARGV[7]) > tonumber(ARGV[i+1]) then return 'budget' end
end
for i=1,2 do
  redis.call('ZADD',KEYS[i],ARGV[1],ARGV[8])
  redis.call('EXPIRE',KEYS[i],65)
end
for i=3,5 do
  redis.call('INCRBY',KEYS[i],ARGV[7])
  redis.call('EXPIRE',KEYS[i],i==4 and 2764800 or 172800)
end
return 'allowed'`;

export async function reserve(
  user: string,
  cost: number,
  config: AIConfig,
  signal: AbortSignal,
): Promise<Admission> {
  signal.throwIfAborted();
  if (!Number.isSafeInteger(cost) || cost <= 0) throw Error("Invalid reservation");
  if (cost > config.userDay || cost > config.day || cost > config.month) return "budget";
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const personalDay = day + ":" + user;
  const endpoint = process.env.KRIBWISE_AI_REDIS_URL;
  const token = process.env.KRIBWISE_AI_REDIS_TOKEN;
  if (endpoint || token) {
    if (!endpoint || !token || new URL(endpoint).protocol !== "https:")
      throw Error("Invalid usage store");
    const keys = [user, "global", day, month, personalDay].map((k) => "{kw-ai}:" + k);
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify([
        "EVAL",
        reserveScript,
        keys.length,
        ...keys,
        now,
        config.perUser,
        config.perApp,
        config.day,
        config.month,
        config.userDay,
        cost,
        randomUUID(),
      ]),
    });
    if (!response.ok) throw Error("Usage store unavailable");
    const { result } = (await boundedJson(response, 1024, signal)) as { result: unknown };
    if (result !== "allowed" && result !== "rate" && result !== "budget")
      throw Error("Invalid admission");
    return result;
  }

  // SQLite serializes concurrent requests from processes sharing the same local disk.
  const directory = process.env.KRIBWISE_AI_DIR;
  if (!directory && (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME))
    throw Error("Shared store required");
  const dir = directory || join(tmpdir(), "kribwise-ai-" + process.getuid?.());
  const { DatabaseSync } = await import("node:sqlite");
  signal.throwIfAborted();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const info = lstatSync(dir);
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid()))
    throw Error("Invalid usage directory");
  const db = new DatabaseSync(join(dir, "usage.sqlite"));
  try {
    db.exec(`PRAGMA busy_timeout=250;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS attempts (account TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS spend (period TEXT PRIMARY KEY, amount INTEGER);`);
    db.prepare("DELETE FROM attempts WHERE at<=?").run(now - 60000);
    // A late request from the previous UTC period must never erase newer reservations.
    db.prepare("DELETE FROM spend WHERE period < ?").run(
      new Date(now - 32 * 86400000).toISOString().slice(0, 7),
    );
    const counts = db
      .prepare("SELECT count(*) AS total, count(*) FILTER (WHERE account=?) AS personal FROM attempts")
      .get(user)!;
    if (Number(counts.total) >= config.perApp || Number(counts.personal) >= config.perUser)
      return "rate";
    const spent = db.prepare("SELECT amount FROM spend WHERE period=?");
    for (const [period, limit] of [
      [day, config.day],
      [month, config.month],
      [personalDay, config.userDay],
    ] as const) {
      if (Number(spent.get(period)?.amount ?? 0) + cost > limit) return "budget";
    }
    db.prepare("INSERT INTO attempts VALUES (?,?)").run(user, now);
    const increment = db.prepare(
      "INSERT INTO spend VALUES (?,?) ON CONFLICT(period) DO UPDATE SET amount=amount+excluded.amount",
    );
    for (const key of [day, month, personalDay]) increment.run(key, cost);
    db.exec("COMMIT");
    return "allowed";
  } finally {
    // Closing without a commit rolls back denials and errors.
    db.close();
  }
}
