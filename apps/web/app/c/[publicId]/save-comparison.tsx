"use client";

import { useFlatDemo } from "../../flat-demo";

export function SaveComparison({ publicId }: { publicId: string }) {
  const { marks, toggle } = useFlatDemo();
  const saved = marks.example.includes(publicId);
  return <button type="button" onClick={() => toggle("example", publicId)} aria-pressed={saved}>
    {saved ? "Kept for this visit ✓" : "Save comparison for this visit"}
  </button>;
}
