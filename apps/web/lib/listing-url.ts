export function usableListingUrl(input: string): string | undefined {
  try {
    if (input.length > 2_000) return undefined;
    const url = new URL(input.trim());
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href : undefined;
  } catch {
    return undefined;
  }
}
