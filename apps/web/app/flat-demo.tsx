"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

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
export const people = ["Maya", "Jonas", "Priya", "Sam"];
const initialBudgets = [130, 140, 150, 125];
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });
export const money = (n: number) => gbp.format(n);
export const total = (house: House) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) * house.weeks / 100;

type DemoSettings = { sharedBudget?: number; hideBudget?: boolean; anonymous?: boolean };
type Marks = Record<"example" | "tray" | "house", string[]>;

function useDemoState({ sharedBudget, hideBudget, anonymous = true }: DemoSettings) {
  const [marks, setMarks] = useState<Marks>({ example: [], tray: [], house: [] });
  function toggle(kind: keyof Marks, id: string) {
    setMarks(current => {
      const ids = current[kind];
      return { ...current, [kind]: ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id] };
    });
  }
  function clearTray() {
    setMarks(current => ({ ...current, tray: [] }));
  }
  const [override, setBudget] = useState<number | null>(null);
  const budget = override ?? sharedBudget ?? initialBudgets[0];
  const budgets = [budget, ...initialBudgets.slice(1)];
  const [houses, setHouses] = useState(examples);
  const [choice, setChoice] = useState<number | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const votes = [1, 1, 0, choice];
  const counts = houses.map((_, i) => votes.filter(v => v === i).length);
  function reset() {
    setBudget(null);
    setHouses(examples);
    setChoice(null);
    setMessages([]);
  }
  return { origin: "demo" as const, marks, toggle, clearTray, hideBudget, anonymous, budgets, setBudget, houses, setHouses, choice, setChoice, votes, counts, messages, setMessages, reset };
}

const Demo = createContext<ReturnType<typeof useDemoState> | null>(null);

export function FlatDemoProvider({ children, ...settings }: DemoSettings & { children: ReactNode }) {
  const value = useDemoState(settings);
  return <Demo.Provider value={value}>{children}</Demo.Provider>;
}

export function useFlatDemo() {
  const value = useContext(Demo);
  if (!value) throw new Error("Missing FlatDemoProvider");
  return value;
}
