import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

function env(name, fallback) {
  return process.env[name] ?? fallback;
}
function allowedMime(buffer) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer.subarray(1, 4).toString("ascii") === "PNG") return "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buffer.length >= 12) {
    const head = buffer.subarray(0, 32).toString("ascii");
    if (head.includes("ftypavif") || head.includes("ftypavis")) return "image/avif";
    if (head.includes("ftyp")) return "video/mp4";
  }
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return "video/webm";
  return null;
}

export async function processPulseMediaBatch({
  dbUrl,
  storageUrl,
  storageKey,
  limit = 4,
}) {
  if (!dbUrl || !storageUrl || !storageKey) throw new Error("Pulse media worker configuration is incomplete");
  const db = new pg.Pool({ connectionString: dbUrl, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 30000 });
  const storage = createClient(storageUrl, storageKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let processed = 0;
  const client = await db.connect();
  try {
    await client.query("set role kw_backend_worker");
    const jobs = await client.query(
      "select * from private.cribwise_outbox_claim($1::text[], $2)",
      [["property_status_media", "property_status"], limit],
    );
    for (const job of jobs.rows) {
      const payload = job.payload;
      try {
        if (job.aggregate_type === "property_status") {
          // Draft and withdrawal events are not requests to publish.
          if (job.event_type !== "property_status.processing") {
            await client.query("select private.cribwise_outbox_settle($1,$2,'success')", [job.id,job.lease_token]);
            processed++;
            continue;
          }
          const result = await client.query(
            "select private.complete_cribwise_property_status_processing($1) as outcome",
            [job.aggregate_id],
          );
          const outcome = result.rows[0]?.outcome;
          await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
            job.id, job.lease_token, outcome === "pending" ? "transient" : "success",
          ]);
          processed++;
          continue;
        }
        if (!payload?.objectKey || !payload?.mediaId || !payload?.statusId) throw new Error("Malformed Pulse media job");
        const downloaded = await storage.storage.from("pulse-status-media").download(payload.objectKey);
        if (downloaded.error || !downloaded.data) throw Object.assign(new Error("Storage unavailable"), { transient: true });
        if (downloaded.data.size !== payload.size || downloaded.data.size > 67108864) {
          throw new Error("Invalid upload size");
        }
        const buffer = new Uint8Array(await downloaded.data.arrayBuffer());
        const mime = allowedMime(buffer);
        if (!mime || (payload.mime && mime !== payload.mime && !(payload.mime === "image/avif" && mime === "image/avif"))) {
          await client.query("select private.fail_cribwise_pulse_media($1,$2,$3)", [
            payload.statusId, payload.mediaId, "Detected MIME type is unsupported",
          ]);
          await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
            job.id, job.lease_token, "permanent",
          ]);
          processed++;
          continue;
        }
        const sha256 = createHash("sha256").update(buffer).digest("hex");
        if (payload.sha256 && payload.sha256 !== sha256) {
          await client.query("select private.fail_cribwise_pulse_media($1,$2,$3)", [
            payload.statusId, payload.mediaId, "Upload hash mismatch",
          ]);
          await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
            job.id, job.lease_token, "permanent",
          ]);
          processed++;
          continue;
        }
        const dir = await mkdtemp(join(tmpdir(), "kw-pulse-"));
        const input = join(dir, "input");
        await writeFile(input, buffer);
        let duration = null;
        let processedObjectKey;
        let thumbnailObjectKey;
        try {
          if (mime.startsWith("video/")) {
            const probe = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", input], { timeout: 10000, maxBuffer: 1024 * 1024 });
            duration = Number(probe.stdout.trim());
            if (!Number.isFinite(duration) || duration <= 0 || duration > 60) throw new Error("Video duration exceeds 60 seconds");
            const processed = join(dir, "processed.mp4");
            await exec("ffmpeg", ["-y", "-i", input, "-map_metadata", "-1", "-vf", "scale='min(1280,iw):-2'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart", processed], { timeout: 120000, maxBuffer: 1024 * 1024 });
            const thumb = join(dir, "thumb.jpg");
            await exec("ffmpeg", ["-y", "-i", input, "-ss", "0.5", "-frames:v", "1", "-vf", "scale=640:-2", thumb], { timeout: 30000, maxBuffer: 1024 * 1024 });
            const processedBytes = await import("node:fs/promises").then(fs => fs.readFile(processed));
            const thumbBytes = await import("node:fs/promises").then(fs => fs.readFile(thumb));
            processedObjectKey = payload.objectKey + ".processed.mp4";
            thumbnailObjectKey = payload.objectKey + ".thumb.jpg";
            const uploadProcessed = await storage.storage.from("pulse-status-media").upload(processedObjectKey, processedBytes, {
              contentType: "video/mp4", upsert: true,
            });
            if (uploadProcessed.error) throw uploadProcessed.error;
            const uploadThumb = await storage.storage.from("pulse-status-media").upload(thumbnailObjectKey, thumbBytes, {
              contentType: "image/jpeg", upsert: true,
            });
            if (uploadThumb.error) throw uploadThumb.error;
          } else {
            const processed = join(dir, mime === "image/png" ? "processed.png" : "processed.jpg");
            await exec("ffmpeg", ["-y", "-i", input, "-map_metadata", "-1", "-vf", "scale='min(1280,iw):-2'", "-frames:v", "1", processed], { timeout: 30000, maxBuffer: 1024 * 1024 });
            const processedBytes = await import("node:fs/promises").then(fs => fs.readFile(processed));
            const outputMime = mime === "image/png" ? "image/png" : "image/jpeg";
            processedObjectKey = payload.objectKey + (outputMime === "image/png" ? ".processed.png" : ".processed.jpg");
            thumbnailObjectKey = payload.objectKey + ".thumb.jpg";
            const uploadProcessed = await storage.storage.from("pulse-status-media").upload(processedObjectKey, processedBytes, {
              contentType: outputMime, upsert: true,
            });
            if (uploadProcessed.error) throw uploadProcessed.error;
            const thumb = join(dir, "thumb.jpg");
            await exec("ffmpeg", ["-y", "-i", input, "-frames:v", "1", "-vf", "scale=640:-2", thumb], { timeout: 30000, maxBuffer: 1024 * 1024 });
            const thumbBytes = await import("node:fs/promises").then(fs => fs.readFile(thumb));
            const uploadThumb = await storage.storage.from("pulse-status-media").upload(thumbnailObjectKey, thumbBytes, {
              contentType: "image/jpeg", upsert: true,
            });
            if (uploadThumb.error) throw uploadThumb.error;
          }
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
        await client.query(
          "select private.complete_cribwise_pulse_media($1,$2,$3,$4,$5,$6,$7,$8)",
          [payload.statusId, payload.mediaId, sha256, mime, buffer.length, duration, processedObjectKey, thumbnailObjectKey],
        );
        await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
          job.id, job.lease_token, "success",
        ]);
      } catch (error) {
        const transient = error?.transient === true;
        if (!transient && payload?.statusId && payload?.mediaId) {
          await client.query("select private.fail_cribwise_pulse_media($1,$2,$3)", [
            payload.statusId, payload.mediaId, "Media processing failed",
          ]);
        }
        await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
          job.id, job.lease_token, transient ? "transient" : "permanent",
        ]);
      }
      processed++;
    }
  } finally {
    client.release(true);
    await db.end();
  }
  return processed;
}
