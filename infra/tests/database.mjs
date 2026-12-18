import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import assert from "node:assert/strict";

export const sql = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

export async function database(t) {
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map((client) => client.end()));
  });
  const config = { user: "postgres", database: "postgres", ssl: false, statement_timeout: 10000 };
  if (process.env.KW_SUPABASE_CI === "1") {
    // Only the disposable local CLI stack created by the CI job is accepted.
    assert.equal(process.env.GITHUB_ACTIONS, "true");
    Object.assign(config, { host: "127.0.0.1", port: 54322, password: "postgres" });
  } else {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const dir = mkdtempSync(join(tmpdir(), "kw-"));
    const password = randomUUID();
    const instance = new EmbeddedPostgres({
      databaseDir: join(dir, "db"),
      user: "postgres",
      password,
      port: 5432,
      postgresFlags: ["-k", dir, "-h", ""],
      autoRehydrateSymlinks: true,
      onLog: (msg) => {
        if (/FATAL|PANIC/.test(msg)) console.error(msg);
      },
    });
    let started = false;
    t.after(async () => {
      if (started) await instance.stop();
      rmSync(dir, { recursive: true, force: true });
    });
    await instance.initialise();
    await instance.start();
    started = true;
    Object.assign(config, { host: dir, port: 5432, password });
  }
  const connect = async () => {
    const client = new Client(config);
    await client.connect();
    clients.push(client);
    return client;
  };
  const admin = await connect();
  if (config.host === "127.0.0.1") {
    // Assertion diffs would copy the disposable nonce into TAP artifacts.
    const marker = process.env.KW_DB_MARKER;
    assert.ok(/^[a-f0-9]{32}$/.test(marker ?? ""), "Missing disposable database marker");
    const proof = await admin.query("select nonce = $1 as valid from public.kw_disposable", [marker]);
    assert.ok(proof.rowCount === 1 && proof.rows[0].valid, "Unexpected database target");
    assert.equal((await admin.query("select 1 from auth.users limit 1")).rowCount, 0);
  } else {
    await admin.query(sql("./local.sql"));
    await admin.query(sql("./supabase/00000000000001-auth-schema.sql"));
  }
  return { admin, connect };
}
