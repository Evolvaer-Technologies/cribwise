"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";

import type { Features, Terms } from "./new/terms";

export type Room = { id: number; name: string; rent: string; terms: Terms };
export type Draft = {
  id: string; kind: "whole" | "room" | "rooms";
  title: string; area: string; description: string;
  features: Features; terms: Record<"whole" | "room",Terms>;
  rents: {whole:string; room:string}; rooms: Room[];
};
type Store = { items: Draft[]; save: (draft: Draft)=>void; remove: (id:string)=>void };
const DraftContext = createContext<Store | null>(null);
export const useDrafts = () => useContext(DraftContext);

// Mounted only inside the account and professional role boundary. Never persist transcripts.
export function DraftProvider({children}:{children:ReactNode}) {
  const [items,setItems] = useState<Draft[]>([]);
  function remove(id:string) { setItems(current=>current.filter(item=>item.id!==id)); }
  function save(draft:Draft) {
    setItems(current=>[draft,...current.filter(item=>item.id!==draft.id)]);
  }
  return <DraftContext.Provider value={{items,save,remove}}>{children}</DraftContext.Provider>;
}

export function DraftShelf() {
  const store = useDrafts();
  const [discard,setDiscard] = useState("");
  if (!store?.items.length) return null;
  return <section className="portfolio draft-shelf" aria-labelledby="draft-title" id="drafts">
    <h2 className="display" id="draft-title">Private drafts ({store.items.length})</h2>
    <p>Preview only · Cleared on refresh, sign-out or role change.</p>
    <div className="portfolio-grid">
      {store.items.map(item=><article key={item.id}>
        <small>{item.kind==="rooms" ? item.rooms.length+" rooms" : item.kind==="room" ? "Individual room" : "Whole property"}</small>
        <h3>{item.title}</h3>
        <p>{item.area || "Area not entered"}</p>
        <div className="draft-actions">
          {discard===item.id ? <>
            <button type="button" onClick={()=>{store.remove(item.id);setDiscard("");}}>Confirm discard</button>
            <button type="button" onClick={()=>setDiscard("")}>Keep draft</button>
          </> : <>
            <Link href={"/professional-listings/new?draft="+item.id}>Resume draft →</Link>
            <button type="button" onClick={()=>setDiscard(item.id)}>Discard</button>
          </>}
        </div>
      </article>)}
    </div>
  </section>;
}
