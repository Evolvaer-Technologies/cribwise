import { load } from "cheerio";

import { listingPrice, type ListingPrice } from "./listing-price";
import { ImportError } from "./import-errors";
import { listingUrl } from "./listing-destination";

type ExtractedListing = {
  price?: ListingPrice;
  ambiguous?: boolean;
  name?: string;
  area?: string;
  weeklyRent?: number;
  deposit?: number;
  bills?: "included" | "excluded" | "partial";
  internet?: "included" | "available" | "unavailable";
  roomType?: string;
  contractWeeks?: number;
  images?: string[];
};

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function nestedObjects(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 12) return [];
  if (Array.isArray(value)) return value.flatMap((child) => nestedObjects(child, depth + 1));
  const item = object(value);
  if (!item) return [];
  return [item, ...nestedObjects(item["@graph"], depth + 1)];
}

export function extractListing(html: string, sourceUrl?: string): ExtractedListing {
  const $ = load(html);
  const metadataTitle = $('meta[property="og:title"]').attr("content")?.trim();
  const heading = $("h1").first().text().trim();
  const pageTitle = $("title").text().trim();
  const title = heading || metadataTitle || pageTitle;
  if (
    /access denied|just a moment|verify (?:that )?you are human|captcha|(?:sign|log) in to continue/i.test(
      [heading, metadataTitle, pageTitle].join(" "),
    ) ||
    $('iframe[src*="captcha"], [id="challenge-form"]').length
  )
    throw new ImportError("provider_unavailable");
  const description =
    $('meta[property="og:description"]').attr("content") ??
    $('meta[name="description"]').attr("content") ??
    "";

  const structured: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_index, element) => {
    try {
      structured.push(...nestedObjects(JSON.parse($(element).text())));
    } catch {
      // Ignore malformed structured data and use visible metadata.
    }
  });
  const listings = structured.filter((item) =>
    ["Apartment", "Accommodation", "LodgingBusiness", "Residence", "Product"].includes(
      String(item["@type"]),
    ),
  );
  const listing = listings[0] ?? structured.find((item) => object(item.address) || item.offers);
  const imageCandidates: unknown[] = [
    ...$('meta[property="og:image"], meta[name="twitter:image"]')
      .map((_index, element) => $(element).attr("content"))
      .get(),
    listing?.image,
  ];
  const images = imageCandidates.slice(0, 32).flatMap((candidate): string[] => {
    const entries = Array.isArray(candidate) ? candidate : [candidate];
    return entries.slice(0, 32).flatMap((entry) => {
      const value = typeof entry === "string" ? entry : object(entry)?.url;
      if (typeof value !== "string" || value.length > 2_000) return [];
      try {
        const url = listingUrl(value, sourceUrl ? new URL(sourceUrl) : undefined);
        return ["http:", "https:"].includes(url.protocol) ? [url.href] : [];
      } catch {
        return [];
      }
    });
  });
  const address = object(listing?.address);
  const locality = address?.addressLocality;
  const descriptionText = [
    description,
    typeof listing?.description === "string" ? listing.description : "",
  ].join(" ");
  const contractMatch = descriptionText.match(
    /\b(\d{2})[- ]week(?:s)?\s+contract\b|\bcontract\s+(?:length\s*)?[:\-]?\s*(\d{2})\s+weeks\b/i,
  );
  const contractWeeks = contractMatch ? Number(contractMatch[1] ?? contractMatch[2]) : undefined;
  const roomType = /\bstudio\b/i.test(descriptionText)
    ? "Studio"
    : /\b(?:en-suite|ensuite)\b/i.test(descriptionText)
      ? "En-suite room"
      : undefined;
  const excluded = /\b(?:bills|utilities)\s+(?:not\s+included|excluded)\b/i.test(descriptionText);
  const included = /\b(?:all\s+)?(?:bills|utilities)\s+included\b/i.test(descriptionText);
  const bills = excluded === included ? undefined : excluded ? "excluded" : "included";
  const depositMatches = [
    ...descriptionText.matchAll(
      /(?<!holding\s)\b(?:tenancy\s+)?deposit\s*(?:of|:)\s*£\s*(\d{2,5}(?:\.\d{1,2})?)\b/gi,
    ),
    ...descriptionText.matchAll(/£\s*(\d{2,5}(?:\.\d{1,2})?)\s+(?:tenancy\s+)?deposit\b/gi),
  ].map((match) => Number(match[1]));
  const deposits = [...new Set(depositMatches)];
  const deposit = deposits.length === 1 ? deposits[0] : undefined;
  const internet = /\b(?:wi-?fi|internet)\s+included\b/i.test(descriptionText)
    ? "included"
    : /\b(?:wi-?fi|internet)\s+available\s+(?:for|at)\s+(?:an?\s+)?(?:extra|additional)\s+(?:cost|fee)\b/i.test(
          descriptionText,
        )
      ? "available"
      : undefined;

  $("script, style, nav, header, footer").remove();
  const main = $("main, [role='main']").first();
  // Walk text nodes in document order without merging neighbouring price labels.
  const pending = (main.length ? main : $("body")).contents().toArray().reverse();
  const text: string[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === "text") text.push(node.data);
    else if ("children" in node) {
      for (let i = node.children.length - 1; i >= 0; i--) pending.push(node.children[i]);
    }
  }
  const pageText = text.join(" ");
  if (
    /verify (?:that )?you are human|complete the captcha|access denied|(?:sign|log) in to (?:view|continue)/i.test(
      pageText.slice(0, 500),
    )
  )
    throw new ImportError("provider_unavailable");
  const prices = listingPrice(
    [title, descriptionText, pageText].join(" "),
    structured.filter((item) => item.offers),
  );
  return {
    name: (typeof listing?.name === "string" ? listing.name : title).slice(0, 100) || undefined,
    area: typeof locality === "string" ? locality.slice(0, 100) : undefined,
    ...prices,
    bills,
    deposit,
    internet,
    roomType,
    contractWeeks,
    images: [...new Set(images)].slice(0, 8),
  };
}
