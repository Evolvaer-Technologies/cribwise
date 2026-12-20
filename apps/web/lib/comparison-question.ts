export const topics = ["weekly", "contract", "deposit", "bills", "journey", "checks", "unsupported"] as const;
export type Topic = typeof topics[number];
export type Question = { topic: Topic; weeklyLimit: number | null };

export function isQuestion(value: unknown): value is Question {
  if (!value || typeof value !== "object") return false;
  const { topic, weeklyLimit } = value as Partial<Question>;
  return !!topic && topics.includes(topic) && (weeklyLimit === null ||
    (typeof weeklyLimit === "number" && Number.isFinite(weeklyLimit) && weeklyLimit >= 0 && weeklyLimit <= 200000));
}

// Match whole questions so a limit or a second condition is never discarded.
const localQuestions = new Map<string, Exclude<Topic, "unsupported">>([
  ["which deposit is lowest", "deposit"],
  ["which home has the lowest deposit", "deposit"],
  ["where are bills included", "bills"],
  ["which homes include bills", "bills"],
  ["what should i ask at a viewing", "checks"],
  ["which is cheapest per week", "weekly"],
  ["which is cheapest over the full contract", "contract"],
  ["how long is the commute", "journey"],
]);

export function localTopic(question: string) {
  return localQuestions.get(question.trim().toLowerCase().replace(/\s+/g, " ").replace(/\s*\?$/, ""));
}
