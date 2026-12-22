export type House = {
  origin: "demo" | "published_listing";
  name: string;
  area: string;
  rent: number;
  bills: number;
  deposit: number | null;
  weeks: number;
  commute: string;
};

export const examples: House[] = [
  { origin: "demo", name: "Oak House", area: "Fallowfield, Manchester", rent: 142, bills: 0, deposit: 250, weeks: 51, commute: "12 min walk" },
  { origin: "demo", name: "The Mill", area: "Salford Quays", rent: 128, bills: 18, deposit: 600, weeks: 44, commute: "24 min bus" },
  { origin: "demo", name: "Victoria Court", area: "Headingley, Leeds", rent: 135, bills: 0, deposit: 300, weeks: 51, commute: "9 min walk" },
];
