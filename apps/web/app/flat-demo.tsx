"use client";

import { readPreferences, type defaults } from "./onboarding/preferences";
import { useEffect, useRef, createContext, useContext, useState, type ReactNode } from "react";

export type House = {
  name: string;
  area: string;
  rent: number;
  bills: number;
  deposit: number | null;
  weeks: number;
  commute: string;
};

export const examples: House[] = [
  { name: "Oak House", area: "Fallowfield, Manchester", rent: 142, bills: 0, deposit: 250, weeks: 51, commute: "12 min walk" },
  { name: "The Mill", area: "Salford Quays", rent: 128, bills: 18, deposit: 600, weeks: 44, commute: "24 min bus" },
  { name: "Victoria Court", area: "Headingley, Leeds", rent: 135, bills: 0, deposit: 300, weeks: 51, commute: "9 min walk" },
];
export const people = ["Maya", "Jonas", "Priya", "Sam"];
const initialBudgets = [130, 140, 150, 125];
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });
export const money = (n: number) => gbp.format(n);
export const total = (house: House) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) * house.weeks / 100;

function useDemoState() {
  const pendingListing = useRef("");
  const [preferences, setPreferences] = useState<typeof defaults | null>(null);
  const [override, setBudget] = useState<number | null>(null);
  useEffect(() => { setPreferences(readPreferences()); }, []);
  const budget = override ?? preferences?.budget ?? initialBudgets[0];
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
  return { pendingListing, preferences, setPreferences, budgets, setBudget, houses, setHouses, choice, setChoice, votes, counts, messages, setMessages, reset };
}

const Demo = createContext<ReturnType<typeof useDemoState> | null>(null);

export function FlatDemoProvider({ children }: { children: ReactNode }) {
  const value = useDemoState();
  return <Demo.Provider value={value}>{children}</Demo.Provider>;
}

export function useFlatDemo() {
  const value = useContext(Demo);
  if (!value) throw new Error("Missing FlatDemoProvider");
  return value;
}
