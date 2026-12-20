import { encodeExpenses, propertyExpensesSchema, type PropertyExpenses } from "@evolvaer/contracts";
import { serviceProvider, type ServiceExtract } from "./provider";

export function expenseProvider(extract: ServiceExtract<PropertyExpenses>) {
  const data = propertyExpensesSchema.parse(extract.data);
  const personal = data.charges.some((c) => c.liability !== "unconfirmed" || c.payment !== "unknown");
  return serviceProvider(
    "recurring_expenses",
    propertyExpensesSchema,
    { ...extract, data },
    personal,
    !personal,
    encodeExpenses,
  );
}
