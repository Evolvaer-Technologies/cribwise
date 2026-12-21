import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { apiError, apiRentPage, apiRentResponse, costAssumptions, decisionPreferences,
  productNames, productResponse } from "../packages/contracts/external-v1.ts";

function schema(contract) {
  const { $schema, ...shape } = z.toJSONSchema(contract, { target: "draft-2020-12" });
  return shape;
}
const ref = { name: "reference", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const paths = {};
function endpoint(path, scope, result, input, example) {
  paths[path] = { [input ? "post" : "get"]: {
    operationId: scope.replace(":", "_"), summary: scope,
    description: "Requires " + scope + ". Reuse the request UUID only when retrying the same request.",
    parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: ref.schema },
      ...(!path.includes("{") ? [
        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 20, default: 10 } },
        { name: "after", in: "query", schema: ref.schema },
      ] : [ref])],
    ...(input ? { requestBody: { required: true, content: { "application/json": { schema: schema(input), example } } } } : {}),
    responses: {
      200: { description: "Licensed intelligence or a synthetic sandbox result", content: {
        "application/json": { schema: schema(result) } } },
      default: { description: "Request rejected or unavailable", content: {
        "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    },
  } };
}
endpoint("/rents", "rents:list", apiRentPage);
endpoint("/rents/{reference}", "rents:read", apiRentResponse);
for (const name of productNames) {
  const [input, example] = name === "true-cost"
    ? [costAssumptions, { lowMinor: 10000, monthlyExtrasMinor: 15000, highMinor: 20000 }]
    : name === "decisions" ? [decisionPreferences, { maxMonthlyRentMinor: 80000, minimumBedrooms: 1, garden: "preferred" }] : [];
  endpoint("/" + name + "/{reference}", name + ":read", productResponse(name), input, example);
}
const spec = {
  openapi: "3.1.0", info: { title: "Kribwise Intelligence", version: "1.1.0" },
  servers: [{ url: "/api/sandbox/v1" }, { url: "/api/v1" }],
  components: { securitySchemes: { credential: { type: "http", scheme: "bearer" } }, schemas: { Error: schema(apiError) } },
  security: [{ credential: [] }], paths,
};
const output = new URL("../apps/web/public/openapi-v1.json", import.meta.url);
const json = JSON.stringify(spec, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8") !== json) throw Error("Run npm run generate:openapi");
} else writeFileSync(output, json);
