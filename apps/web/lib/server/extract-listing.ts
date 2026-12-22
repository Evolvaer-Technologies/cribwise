import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";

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

// Iterative traversal avoids a call stack proportional to external HTML depth.
function* nodes(root:Tree.ParentNode,visible=false) {
  const pending=root.childNodes.slice().reverse();
  while(pending.length) {
    const node=pending.pop()!;
    if(visible && "tagName" in node && ["script","style","nav","header","footer"].includes(node.tagName)) continue;
    yield node;
    if("childNodes" in node) {
      for(let i=node.childNodes.length-1;i>=0;i--) pending.push(node.childNodes[i]);
    }
  }
}
function textOf(root:Tree.ParentNode,visible=false) {
  const text:string[]=[];
  for(const node of nodes(root,visible)) if("value" in node) text.push(node.value);
  return text.join(visible?" ":"");
}
export function extractListing(html: string, sourceUrl?: string): ExtractedListing {
  if(Buffer.byteLength(html)>1_000_000) throw new ImportError("unsupported_content");
  const document=parse(html);
  const meta=new Map<string,string>();
  const imagesFromMeta:string[]=[];
  const structured:Record<string,unknown>[]=[];
  let heading:string|undefined, pageTitle="", body:Tree.Element|undefined;
  for(const element of nodes(document)) {
    if(!("tagName" in element)) continue;
    const attr=(name:string)=>element.attrs.find(a=>a.name===name)?.value;
    const tag=element.tagName;
    if(attr("id")==="challenge-form" || (tag==="iframe" && attr("src")?.includes("captcha")))
      throw new ImportError("provider_unavailable");
    if(tag==="body") body=element;
    if(tag==="h1") heading ??= textOf(element).trim();
    if(tag==="title") pageTitle+=textOf(element).trim();
    if(tag==="meta") {
      const content=attr("content");
      if(content===undefined) continue;
      for(const key of [attr("property"),attr("name")]) if(key && !meta.has(key)) meta.set(key,content);
      if(attr("property")==="og:image" || attr("name")==="twitter:image") imagesFromMeta.push(content);
    }
    if(tag==="script" && attr("type")==="application/ld+json") {
      try {
        for(const item of nestedObjects(JSON.parse(textOf(element)))) {
          if(structured.length>=2048) break;
          structured.push(item);
        }
      } catch { /* Malformed structured data can fall back to visible text. */ }
    }
  }
  const metadataTitle=meta.get("og:title")?.trim();
  const title = heading || metadataTitle || pageTitle;
  if (
    /access denied|just a moment|verify (?:that )?you are human|captcha|(?:sign|log) in to continue/i.test(
      [heading, metadataTitle, pageTitle].join(" "),
    )
  ) throw new ImportError("provider_unavailable");
  const description=meta.get("og:description") ?? meta.get("description") ?? "";
  const listings = structured.filter((item) =>
    ["Apartment", "Accommodation", "LodgingBusiness", "Residence", "Product"].includes(
      String(item["@type"]),
    ),
  );
  const listing = listings[0] ?? structured.find((item) => object(item.address) || item.offers);
  const imageCandidates:unknown[]=[...imagesFromMeta,listing?.image];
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

  let main:Tree.Element|undefined;
  for(const node of nodes(body??document,true)) {
    if("tagName" in node && (node.tagName==="main" || node.attrs.some(a=>a.name==="role" && a.value==="main"))) {
      main=node;
      break;
    }
  }
  const pageText=textOf(main??body??document,true);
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
