import { assistantResponse } from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson, InvalidInput } from "../../../../lib/server/ai/input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Origin" };
const requestSchema = z.strictObject({
  question: z.string().trim().min(1).max(500),
});
const guides = [
  {
    matches: /\b(rent|bill|utility|cost|budget|afford)\b/i,
    title: "Housing costs",
    summary: "Advertised rent is not necessarily the total cost of living in a home.",
    implication: "Check which bills, fees and move-in costs are included, and use your own budget for affordability.",
    question: "Which recurring and upfront costs are not included in the rent?",
  },
  {
    matches: /\b(deposit|tenancy|contract|lease|notice)\b/i,
    title: "Tenancy terms",
    summary: "The agreement and current rules determine the terms that apply to a tenancy.",
    implication: "Check the written agreement and current official guidance; a general explanation is not legal advice.",
    question: "Which dates, charges and responsibilities are stated in the agreement?",
  },
  {
    matches: /\b(view|viewing|inspect|condition|repair|damp|mould|mold)\b/i,
    title: "Viewing checks",
    summary: "A viewing gives a snapshot of visible conditions, not a guarantee about future performance.",
    implication: "Separate what you observe from information supplied by an agent or landlord, and record anything that needs follow-up.",
    question: "What should be checked or confirmed in writing before deciding?",
  },
  {
    matches: /\b(community|neighbour|neighbor|noise|experience|report)\b/i,
    title: "Community reports",
    summary: "Community reports describe individual experiences and may not represent every home or resident.",
    implication: "Consider the date, exact property scope and whether other evidence supports a report.",
    question: "When and where was the experience reported, and is it still relevant?",
  },
];

export async function POST(request: Request) {
  try {
    if (request.headers.has("authorization"))
      return Response.json({ code: "unavailable" }, { status: 400, headers });
    const raw = await boundedJson(
      request,
      4096,
      AbortSignal.any([request.signal, AbortSignal.timeout(3000)]),
    );
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) return Response.json({ code: "invalid_input" }, { status: 400, headers });
    const guide = guides.find((item) => item.matches.test(parsed.data.question)) ?? {
      title: "Housing questions",
      summary: "A useful housing decision separates confirmed information, estimates and unknowns.",
      implication: "This guest assistant gives general guidance only and does not access property records or personal information.",
      question: "What information would need to be confirmed before acting?",
    };
    const result = assistantResponse.parse({
      tool: "explain_housing",
      answer: {
        title: guide.title,
        summary: guide.summary,
        supportingFacts: [],
        personalImplications: [guide.implication],
        uncertainties: ["No property, account, comparison or community records were accessed."],
        recommendedQuestions: [guide.question],
        evidenceIds: [],
        knowledgeReferences: [],
        mode: "deterministic",
      },
      financialCalculation: null,
      claims: [],
      evidence: [],
      propertyCards: [],
      communityObservations: [],
      calculations: [],
      context: {
        propertyId: null,
        comparisonId: null,
        groupId: null,
        locationComparisonId: null,
        housingProfileId: null,
        housingProfileVersion: null,
      },
      suggestedActions: [{
        id: "guest-follow-up",
        kind: "ask_question",
        label: guide.question,
        requiresConfirmation: false,
      }],
    });
    return Response.json(result, { headers });
  } catch (error) {
    return Response.json(
      { code: error instanceof InvalidInput || error instanceof z.ZodError ? "invalid_input" : "unavailable" },
      { status: error instanceof InvalidInput || error instanceof z.ZodError ? 400 : 503, headers },
    );
  }
}
