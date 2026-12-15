export const preferencesKey = "cribwise-onboarding-v1";
export const years = ["First year", "Second year", "Final year", "Postgraduate", "Other"];
export const defaults = { name: "", year: "", budget: 130, anonymous: true, shareBudget: false };

export function readPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(preferencesKey) ?? "null");
    if (!value) return null;
    return {
      name: typeof value.name === "string" ? value.name.trim().slice(0, 50) : "",
      year: years.includes(value.year) ? String(value.year) : "",
      budget: Number.isInteger(value.budget) && value.budget >= 80 && value.budget <= 200 ? Number(value.budget) : 130,
      anonymous: value.anonymous !== false,
      shareBudget: value.shareBudget === true,
    };
  } catch {
    return null;
  }
}
