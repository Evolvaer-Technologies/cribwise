const suffixes = new Map([
  ["rd", "road"],
  ["st", "street"],
  ["ave", "avenue"],
  ["ln", "lane"],
  ["cl", "close"],
]);

export function ukStreet(words: string[]) {
  const last = words.length - 1;
  words[last] = suffixes.get(words[last]) ?? words[last];
  return words.join(" ");
}

export function ukUnit(value?: string) {
  return value?.replace(/^(flat|apartment|apt|unit|room)\s+/u, "");
}
