import { z } from "zod";
import {
  pulseViewedStatus,
  type PulseViewedStateService,
  type PulseViewedStatus,
} from "@evolvaer/contracts";

export function pulseViewedStateKey(account: string | null) {
  return ["kw.pulse.viewed.v1", process.env.NODE_ENV, account ?? "guest"].join(".");
}

export function pulseViewedStateAdapter(
  account: string | null,
  storage: Pick<Storage, "getItem" | "setItem">,
  clock: () => number = Date.now,
): PulseViewedStateService {
  const key = pulseViewedStateKey(account);
  const read = (): PulseViewedStatus[] => {
    const parsed = z.array(pulseViewedStatus).safeParse(JSON.parse(storage.getItem(key) ?? "[]"));
    return parsed.success ? parsed.data : [];
  };
  const write = (rows: PulseViewedStatus[]) => {
    try {
      storage.setItem(key, JSON.stringify(rows));
    } catch {
      // Viewed state is transient and must never block status or property content.
    }
    return rows;
  };
  return {
    list() {
      try {
        return read();
      } catch {
        return [];
      }
    },
    seenStatus(statusId) {
      return this.list().some((row) => row.statusId === statusId);
    },
    seen(statusIds) {
      const seen = new Set(this.list().map((row) => row.statusId));
      return statusIds.map((statusId) => seen.has(statusId));
    },
    markSeen(propertyKey, statusId, viewedAt) {
      const rows = this.list();
      const next = [{
        statusId,
        propertyKey,
        viewedAt: viewedAt ?? new Date(clock()).toISOString(),
      }];
      const rest = rows.filter((row) => row.statusId !== statusId);
      return write([...next, ...rest]);
    },
  };
}
