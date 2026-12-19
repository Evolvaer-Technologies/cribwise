import { waterSchema, type WaterData } from "@evolvaer/contracts";
import { serviceProvider, type ServiceExtract } from "./provider";
export function waterProvider(extract: ServiceExtract<WaterData>) {
  const data = waterSchema.parse(extract.data);
  const personal =
    !!data.reportedBill ||
    data.payment !== "unknown" ||
    data.water?.annualLitres != null ||
    data.wastewater?.annualLitres != null;
  return serviceProvider("water", waterSchema, { ...extract, data }, personal);
}
