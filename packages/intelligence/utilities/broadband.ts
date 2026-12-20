import { broadbandSchema, type BroadbandData } from "@evolvaer/contracts";
import { serviceProvider, type ServiceExtract } from "./provider";

export function broadbandProvider(extract: ServiceExtract<BroadbandData>) {
  return serviceProvider(
    "broadband",
    broadbandSchema,
    extract,
    extract.data.kind === "resident_measured",
    extract.data.kind === "advertised",
  );
}
