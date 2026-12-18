import type { House } from "@/app/flat-demo";
import { normalizeLocalComparisons } from "@/lib/local-comparisons";

export const oak: House = {
  origin: "demo",
  name: "Oak House",
  area: "Manchester",
  rent: 142,
  bills: 0,
  weeks: 51,
  deposit: 250,
  commute: "12 min walk",
};
export const mill: House = {
  origin: "demo",
  name: "The Mill",
  area: "Salford",
  rent: 128,
  bills: 18,
  weeks: 44,
  deposit: 600,
  commute: "24 min bus",
};
export const draft = {
  id: "fixture",
  title: "Two homes",
  destination: "Station",
  createdAt: "2026-12-18T00:00:00Z",
  options: [
    {
      name: oak.name,
      weeklyRent: 142,
      contractWeeks: 51,
      bills: "included",
      commuteMinutes: 12,
      commuteMode: "walk",
    },
    {
      name: mill.name,
      weeklyRent: 128,
      contractWeeks: 44,
      deposit: 600,
      commuteMinutes: 24,
      commuteMode: "transit",
    },
  ],
};
export const comparison = normalizeLocalComparisons([draft])[0];
export const url = "https://fixture.example/listing";
export const html = `<meta name="description" content="Studio. Bills included. Deposit: £250. 51 week contract">
<script type="application/ld+json">{"@type":"Apartment","name":"Oak House","address":{"addressLocality":"Manchester"},"image":"/oak.jpg"}</script>
<main>£142 per week</main>`;
