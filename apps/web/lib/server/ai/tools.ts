import "server-only";
import { assistantRequest, assistantResponse } from "@evolvaer/contracts";
import { explainHousing } from "./explanations";
import { contextInput } from "../context/topics";

export async function invokeHousingTool(request: Request, raw: unknown) {
  const parsed = assistantRequest.parse(raw);
  const context = contextInput.parse({
    ...parsed.context,
    topic: parsed.tool === "viewing_checklist" ? "checks" : parsed.context.topic,
    question: parsed.question,
  });
  const answer = await explainHousing(request, context, {
    allowAI: parsed.tool === "viewing_checklist" ? false : parsed.allowAI,
  });
  if (!answer) return null;
  return assistantResponse.parse({ tool: parsed.tool, answer });
}
