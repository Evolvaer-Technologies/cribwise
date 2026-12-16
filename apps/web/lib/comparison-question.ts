export const topics = ["weekly", "contract", "deposit", "bills", "journey", "checks", "unsupported"] as const;
export type Topic = typeof topics[number];
export type Question = { topic: Topic; weeklyLimit: number | null };

export function isQuestion(value: unknown): value is Question {
  if (!value || typeof value !== "object") return false;
  const { topic, weeklyLimit } = value as Partial<Question>;
  return !!topic && topics.includes(topic) && (weeklyLimit === null ||
    (typeof weeklyLimit === "number" && Number.isFinite(weeklyLimit) && weeklyLimit >= 0 && weeklyLimit <= 200000));
}
