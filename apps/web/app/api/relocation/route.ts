import { z } from "zod";
import { commerceUser } from "@/lib/server/commerce/context";
import { boundedJson } from "@/lib/server/ai/input";
import { matchShift, occurrence } from "@/lib/server/relocation";

const input = z.strictObject({
  home: z.string().trim().min(3).max(200),
  programme: z.uuid(),
  patterns: z.array(z.strictObject({ shift: z.uuid(), day: z.iso.date() })).min(1).max(7),
});
const reply = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization" },
});

// Bound work even when several authenticated accounts submit checks together.
let minute = 0;
let remaining = 0;
export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_RELOCATION_ENABLED !== "true") return reply(null, 404);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
  try {
    const actor = await commerceUser(request);
    if (!actor) return reply(null, 401);
    const { home, programme, patterns } = input.parse(await boundedJson(request, 4096, signal));
    const now = Math.floor(Date.now() / 60000);
    if (minute !== now) { minute = now; remaining = 60; }
    if (remaining < patterns.length) return reply(null, 429);
    remaining -= patterns.length;
    const results = [];
    for (const { shift, day } of patterns) {
      const { data, error } = await actor.client.rpc("cribwise_shift_occurrence", {
        p_programme: programme, p_shift: shift, p_day: day,
      });
      const window = occurrence.safeParse(data);
      results.push(error || !window.success || signal.aborted ? null :
        await matchShift(home, window.data, signal));
    }
    return reply(results);
  } catch { return reply(null, 400); }
}
