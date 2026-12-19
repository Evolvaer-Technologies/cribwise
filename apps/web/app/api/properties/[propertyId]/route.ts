import { passportRequest } from "@/lib/server/passport";

export async function GET(request: Request, context: { params: Promise<{ propertyId: string }> }) {
  return passportRequest(request, (await context.params).propertyId);
}
