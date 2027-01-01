// 100-unit square, clockwise from the roof apex. Measured path length: 306.003.
export const homePath = "M50 5 Q54 5 59 9 L88 32 Q96 38 96 48 V80 Q96 95 81 95 H19 Q4 95 4 80 V48 Q4 38 12 32 L41 9 Q46 5 50 5 Z";
export const perimeter = 306;
export const homeSizes = { compact: 52, default: 84, large: 104 } as const;
export type HomeStatusProps = {
  size?: keyof typeof homeSizes;
  variant?: "status" | "create" | "property";
  activeStatusCount?: number;
  viewedStatusCount?: number;
  /** One viewed flag per active update, in display order. */
  statusSegments?: readonly boolean[];
};

export function homeOutline({variant="status", activeStatusCount=1, viewedStatusCount=0, statusSegments}:HomeStatusProps) {
  const count = variant==="status" ? (statusSegments?.length ?? Math.max(0, Math.floor(activeStatusCount))) : 0;
  const viewed = statusSegments?.filter(Boolean).length ?? Math.min(count,Math.max(0,Math.floor(viewedStatusCount)));
  const unseen = count-viewed;
  // Keep both states visible even when many updates collapse into eight slots.
  const slots = Math.min(8, count);
  const muted = viewed && unseen ? Math.max(1,Math.min(slots-1,Math.round(slots*viewed/count))) : viewed;
  const length = perimeter/Math.max(1,slots);
  const segments = Array.from({length:slots},(_,index)=>({
    viewed:statusSegments && slots===count ? statusSegments[index] : index<muted,
    offset:-(index*length+4),
  }));
  return {unseen,segments,dash:[length-8,perimeter-length+8]};
}
