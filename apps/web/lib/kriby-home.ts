// Only suggest amounts with an explicit period or deposit label. The user
// confirms each suggestion before it is used in the private comparison.
export function describeHome(description: string) {
  const text = description.trim().slice(0, 600);
  const weekly = [...text.matchAll(/(?:^|[\s,])(?:£\s*)?(\d{1,6}(?:\.\d{1,2})?)\s*(?:pounds?\s*)?(?:(?:a|per)\s+week|\/week|weekly|pw)\b/gi)];
  const weeks = [...text.matchAll(/(?:^|[\s,])(\d{1,3})[ -]+weeks?\b/gi)];
  const deposits = [...text.matchAll(/(?:\bdeposit(?:\s+of|\s+is)?\s*:?\s*£?\s*(\d{1,6}(?:\.\d{1,2})?)(?!\.\d|\s*weeks?\b)(?=$|[\s,.])|(?:^|[\s,])£?(\d{1,6}(?:\.\d{1,2})?)\s*(?:pounds?\s*)?deposit\b)/gi)];
  const name = text.split(/[,;\n£]|\s+(?=(?:is|costs|at|for|rent|deposit)\b|\d+\s*(?:pounds?|a week|per week|weeks?|pw)\b)/i)[0]
    .replace(/^(?:my (?:first|second) home is |it[’']s called |called )/i, "").trim();
  const weekDeposit = /\b(?:deposit(?: of| is)?\s+\d+[ -]*weeks?|\d+[ -]*weeks?['’]?\s+(?:rent\s+)?deposit)\b/i.test(text);
  const extraCost = /\b(?:bills?|fees?|utilities|travel|parking)\s*(?:are|is|of|:)?\s*£?\d|\b(?:a|per) week (?:in |for )?(?:bills?|fees?|utilities|travel|parking)\b/i.test(text);
  const uncertain = /[€$]|\d,\d|\b(?:monthly|month|pcm|whole property|total|about|around|between|or|not|from)\b/i.test(text);
  return {
    name: name.length <= 100 && !/^(?:\d+|https?:)/i.test(name) ? name : "",
    weeklyRent: !uncertain && !extraCost && weekly.length === 1 ? weekly[0][1] : "",
    contractWeeks: !weekDeposit && weeks.length === 1 && Number(weeks[0][1]) >= 1 && Number(weeks[0][1]) <= 104 ? weeks[0][1] : "",
    deposit: !weekDeposit && !uncertain && deposits.length === 1 ? deposits[0][1] ?? deposits[0][2] : "",
  };
}
