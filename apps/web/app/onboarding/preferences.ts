// Keep the existing metadata key and study options for saved profiles.
export const profileLabels = ["First-time renter", "Solo renter", "Sharing", "Renting with family", "First year", "Second year", "Final year", "Postgraduate", "Other"];
export const minimum = 80;
export const maximum = 500;
export const defaults = { name: "", year: "", budget: 130, anonymous: true, shareBudget: false };

export function normalizePreferences(value: unknown): typeof defaults | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  return {
    name: typeof item.name === "string" ? item.name.trim().slice(0, 50) : "",
    year: typeof item.year === "string" && profileLabels.includes(item.year) ? item.year : "",
    budget: typeof item.budget === "number" && Number.isInteger(item.budget) &&
      item.budget >= minimum && item.budget <= maximum ? item.budget : defaults.budget,
    anonymous: item.anonymous !== false,
    shareBudget: item.shareBudget === true,
  };
}
