export function suggestMonthlyRent(text: string): string | undefined {
  const input = text.trim();
  if (!input || /[€$]|\b(?:about|around|approximately|between|from|up to|or|not|instead|bills?|utilities|fees?|deposit)\b/i.test(input))
    return;
  if (/[-−]\s*£/.test(input) || [...input.matchAll(/£|\bpounds?\b/gi)].length !== 1) return;

  if (/[-−–—]\s*\d|\d\s+\d|\b(?:minus|negative)\b/i.test(input)) return;
  const matches = [...input.matchAll(
    /(?:£\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)|(?<![\w.,+−-])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*pounds?)\s*(?:(?:a|per)\s+|\/\s*)?(?:month(?:ly)?|pcm)\b/gi,
  )];
  if (matches.length !== 1) return;

  const amount = (matches[0][1] ?? matches[0][2]).replaceAll(",", "");
  const [whole, fraction = ""] = amount.split(".");
  if (whole.length > 7 || Number(whole) === 0 && !/[1-9]/.test(fraction)) return;
  return whole + (fraction ? "." + fraction : "");
}

function labeledField(text: string, label: "title" | "area", maxLength: number): string | undefined {
  const expression = new RegExp(`(?:^|[;\\n])\\s*(?:listing\\s+)?${label}\\s*:\\s*([^;\\n]+)`, "gi");
  const matches = [...text.matchAll(expression)];
  if (matches.length !== 1) return;
  const value = matches[0][1].trim();
  return value && value.length <= maxLength ? value : undefined;
}

export function suggestListingDetails(text: string, multipleRooms: boolean) {
  return {
    title: labeledField(text, "title", 80),
    area: labeledField(text, "area", 100),
    monthlyRent: multipleRooms ? undefined : suggestMonthlyRent(text),
  };
}
