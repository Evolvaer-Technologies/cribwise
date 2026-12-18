import ipaddr from "ipaddr.js";
import { ImportError } from "./import-errors";

export function listingUrl(input: string, base?: URL) {
  if (!input.trim() || input.length > 2000 || (!base && !/^https?:\/\//i.test(input.trim())))
    throw new ImportError("invalid_url");
  let url: URL;
  try {
    url = new URL(input, base);
  } catch {
    throw new ImportError("invalid_url");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.href.length > 2000
  )
    throw new ImportError("invalid_url");
  const host = url.hostname.replace(/\.$/, "");
  if (
    (url.port && !["80", "443"].includes(url.port)) ||
    !host.includes(".") ||
    ipaddr.isValid(host) ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|home\.arpa)$/.test(host)
  )
    throw new ImportError("unsupported_destination");
  url.hash = "";
  return url;
}

export function publicAddress(address: string) {
  if (!ipaddr.isValid(address)) return false;
  const ip = ipaddr.parse(address);
  if (ip.range() !== "unicast") return false;
  if (ip.kind() === "ipv4")
    return address !== "168.63.129.16" && !ip.match(ipaddr.parseCIDR("198.18.0.0/15"));
  return (
    ip.match(ipaddr.parseCIDR("2000::/3")) &&
    !["2001::/23", "2002::/16", "3fff::/20"].some((range) => ip.match(ipaddr.parseCIDR(range)))
  );
}
