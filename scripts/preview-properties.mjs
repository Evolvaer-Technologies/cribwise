import { readFileSync, statSync } from "node:fs";
import { runnerImport } from "vite";

try {
  const [, , file, ...extra] = process.argv;
  if (!file || extra.length || file.startsWith("-")) throw Error();
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > 8_000_000) throw Error();
  const { module } = await runnerImport("./apps/web/lib/legacy-preview.ts", {
    configFile: false,
    envFile: false,
    envDir: false,
    logLevel: "silent",
  });
  const report = module.previewFile(JSON.parse(readFileSync(file, "utf8")));
  console.log(JSON.stringify(report, null, 2));
  if (report.skipped.length) process.exitCode = 2;
} catch {
  console.error("Preview failed. Supply one valid local JSON batch up to 8 MB. No records written.");
  process.exitCode = 1;
}
