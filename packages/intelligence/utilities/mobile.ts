import { mobileSchema, type MobileData } from "@evolvaer/contracts";
import { serviceProvider, type ServiceExtract } from "./provider";
export function mobileProvider(extract: ServiceExtract<MobileData>) {
  const data = mobileSchema.parse(extract.data);
  return serviceProvider(
    "mobile",
    mobileSchema,
    { ...extract, data },
    data.observations.some((o) => o.kind !== "modelled"),
  );
}
