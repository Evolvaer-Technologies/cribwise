import { passportRequest } from "@/lib/server/passport";

export async function POST(request: Request, context: { params: Promise<{ propertyId: string }> }) {
  return passportRequest(request, (await context.params).propertyId, true);
}
