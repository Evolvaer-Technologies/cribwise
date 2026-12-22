"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { examples } from "@evolvaer/client/examples";
export { examples, type House } from "@evolvaer/client/examples";

export const people = ["Maya", "Jonas", "Priya", "Sam"];
const initialBudgets = [130, 140, 150, 125];
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });
export const money = (n: number) => gbp.format(n);
export { total } from "@evolvaer/client/pricing";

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
