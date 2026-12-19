import { waterSchema, type WaterData } from "@evolvaer/contracts";
import { serviceProvider, type ServiceExtract } from "./provider";
export function waterProvider(extract: ServiceExtract<WaterData>) {
  return serviceProvider("water", waterSchema, extract, !!extract.data.reportedBill);
}
