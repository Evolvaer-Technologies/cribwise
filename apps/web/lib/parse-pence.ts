import { livingPence } from "@evolvaer/contracts";

export function parsePence(value: string) {
  if (/^0{1,9}(?:\.0{1,2})?$/.test(value.trim())) return 0;
  try {
    return livingPence(value);
  } catch {
    return null;
  }
}
