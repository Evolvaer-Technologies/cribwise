// Weekly GBP minor units, manually calculated monthly and annual expected values.
export const cases = [
  [12000, 0, 52000, 624000],
  [15000, 3000, 78000, 936000],
  [1, 0, 4, 52],
  [2, 0, 9, 104],
  [0, 0, 0, 0],
  [90000, 15000, 455000, 5460000],
  [12000, null, null, null],
  [null, 1000, null, null],
];
const pair = {
  origin: "synthetic",
  consent: true,
  complete: true,
  verified: true,

  currency: "GBP",
  period: "2026-10",
};
export const observations = [
  { ...pair, index: 0, scope: "home-0", actual: 51000 },
  { ...pair, index: 1, scope: "home-1", actual: 80000 },
  { ...pair, index: 2, scope: "home-2", actual: 10, consent: false },
  { ...pair, index: 3, scope: "home-3", actual: 90, period: "2026-11" },
  { ...pair, index: 6, scope: "home-6", actual: 40000 },
  { ...pair, index: 4, scope: "home-4", actual: 0, origin: "demo" },
];
