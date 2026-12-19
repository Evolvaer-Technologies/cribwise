// Local editorial tool only. Never register as an application route.
import { runnerImport } from "vite";
import { fileURLToPath } from "node:url";
const load = async (file) =>
  (
    await runnerImport(fileURLToPath(new URL(file, import.meta.url)), {
      configFile: false,
      envDir: false,
    })
  ).module;
const { knowledgeHash, createKnowledgeBase } = await load("./service.ts");
const { initialKnowledge } = await load("./v1.ts");
createKnowledgeBase(initialKnowledge);
const [id, version] = process.argv.slice(2);
const rows = initialKnowledge.filter(
  (e) => (!id || e.id === id) && (!version || String(e.version) === version),
);
if (!rows.length) throw Error("Unknown entry or version");
for (const entry of rows) {
  if (id) console.log(JSON.stringify({ ...entry, contentHash: knowledgeHash(entry) }, null, 2));
  else console.log(entry.id, entry.version, entry.status, entry.reviewDate);
}
