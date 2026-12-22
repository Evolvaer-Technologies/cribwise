import { createHmac } from "node:crypto";
import { commerceUser, commerceServiceClient } from "@/lib/server/commerce/context";
import { storeExpiry } from "@/lib/server/commerce/store";
import { boundedProviderJson } from "@/lib/server/ai/input";

const headers = { "Cache-Control":"private, no-store", Vary:"Authorization" };
const unavailable = (status:number) => Response.json({error:"unavailable"},{status,headers});
let inFlight = 0;
const nextCheck = new Map<string,number>();

// Refresh only the authenticated buyer. Never accept a price, receipt status or user ID from a device.
export async function POST(request: Request) {
  const secret = process.env.KRIBWISE_STORE_SECRET;
  const salt = process.env.KRIBWISE_STORE_ID_KEY;
  const products = process.env.KRIBWISE_STORE_PRODUCTS?.split(",").filter(Boolean);
  const stage = process.env.KRIBWISE_ENV;
  if (!secret || !salt || salt.length < 32 || !products?.length || !["staging","production"].includes(stage ?? ""))
    return unavailable(404);
  if (request.body || !request.headers.has("authorization")) return unavailable(400);
  if (inFlight >= 8) return unavailable(429);
  inFlight++;
  try {
    const user = await commerceUser(request);
    if (!user) return unavailable(401);
    const rpc = commerceServiceClient("store");
    if (!rpc) return unavailable(503);
    const id = createHmac("sha256",salt).update(user.user.id).digest("hex");
    const now = Date.now();
    if ((nextCheck.get(id) ?? 0) > now) return unavailable(429);
    if (nextCheck.size >= 2048) {
      for (const [key,until] of nextCheck) if (until <= now) nextCheck.delete(key);
      if (nextCheck.size >= 2048) return unavailable(429);
    }
    nextCheck.set(id,now+2000);
    const signal = AbortSignal.any([request.signal,AbortSignal.timeout(5000)]);
    const response = await fetch("https://api.revenuecat.com/v1/subscribers/" + id,{
      headers:{Authorization:"Bearer "+secret},signal,redirect:"error",cache:"no-store",
    });
    if (!response.ok) return unavailable(503);
    const expiry = storeExpiry(await boundedProviderJson(response,128000,signal),id,products,stage==="production",now);
    const stamp = new Date(now).toISOString();
    const {error,data} = await rpc.rpc("verify_cribwise_store_access",{
      p_account:user.user.id,p_until:expiry ?? stamp,p_checked:stamp,
    });
    if (error || !data) return unavailable(503);
    return Response.json({subject:id,products},{headers});
  } catch { return unavailable(503); }
  finally { inFlight--; }
}
