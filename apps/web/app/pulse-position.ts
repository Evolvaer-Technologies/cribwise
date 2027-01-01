import { z } from "zod";
import {
  pulseFeedPosition,
  type PulseFeedPosition,
  type PulsePositionService,
} from "@evolvaer/contracts";

export function pulsePositionKey(account: string | null) {
  return ["kw.pulse.position.v1", process.env.NODE_ENV, account ?? "guest"].join(".");
}

export function pulsePositionAdapter(
  account: string | null,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): PulsePositionService {
  const key = pulsePositionKey(account);
  const read = (): { feed: PulseFeedPosition | null; properties: Record<string, string> } => {
    try {
      const parsed = z.object({
        feed: pulseFeedPosition.nullable(),
        properties: z.record(z.string(), z.string()),
      }).safeParse(JSON.parse(storage.getItem(key) ?? '{"feed":null,"properties":{}}'));
      return parsed.success ? parsed.data : { feed: null, properties: {} };
    } catch {
      return { feed: null, properties: {} };
    }
  };
  const write = (feed: PulseFeedPosition | null, properties: Record<string, string>) => {
    try {
      storage.setItem(key, JSON.stringify({ feed, properties }));
    } catch {
      // Position restoration is optional and must never block the Pulse UI.
    }
  };
  return {
    readFeed() {
      return read().feed;
    },
    saveFeed(feed) {
      const current = read();
      write(feed, current.properties);
    },
    readProperty(propertyKey) {
      return read().properties[propertyKey] ?? null;
    },
    saveProperty(propertyKey, statusId) {
      const current = read();
      write(current.feed, { ...current.properties, [propertyKey]: statusId });
    },
    clearProperty(propertyKey) {
      const current = read();
      const properties = { ...current.properties };
      delete properties[propertyKey];
      write(current.feed, properties);
    },
  };
}
