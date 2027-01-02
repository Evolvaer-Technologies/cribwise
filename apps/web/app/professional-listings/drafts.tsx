"use client";

import { draftChecks } from "./checks";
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
  const [search,setSearch] = useState("");
  const [progress,setProgress] = useState("");
  if (!store?.items.length) return null;
  const query = search.trim().toLowerCase();
  const drafts = store.items.map(item=>({item,checks:draftChecks(item)})).filter(({item,checks})=>
    [item.title,item.area].join(" ").toLowerCase().includes(query) &&
    (!progress || (progress==="complete" ? checks.every(check=>!check.hint)
      : checks.some(check=>check.label===progress && check.hint)))
  );
  function reset() { setProgress(""); setSearch(""); setDiscard(""); }
  return <section className="portfolio draft-shelf" aria-labelledby="draft-title" id="drafts">
    <h2 className="display" id="draft-title">Private drafts ({store.items.length})</h2>
    <p>Preview only · Cleared on refresh, sign-out or role change.</p>
    <div className="portfolio-tools">
      <input type="search" aria-label="Search drafts" placeholder="Title or area" value={search}
        onChange={e=>{setSearch(e.target.value);setDiscard("");}}/>
      <select aria-label="Draft progress" value={progress} onChange={e=>{setProgress(e.target.value);setDiscard("");}}>
        <option value="">All drafts</option>
        <option value="Details">Needs details</option>
        <option value="Rent">Check rent or terms</option>
        <option value="complete">Details and rent complete</option>
      </select>
    </div>
    {(search || progress) && <div className="portfolio-results">
      <p role="status">{drafts.length ? drafts.length+" of "+store.items.length+(store.items.length===1 ? " draft" : " drafts") : "No matching drafts"}</p>
      <button type="button" onClick={reset}>Reset draft filters</button>
    </div>}
    <div className="portfolio-grid">
      {drafts.map(({item,checks})=><article key={item.id}>
        <small>{item.kind==="rooms" ? item.rooms.length+" rooms" : item.kind==="room" ? "Individual room" : "Whole property"}</small>
        <h3>{item.title}</h3>
        <p>{item.area || "Area not entered"}</p>
        <ul className="draft-progress">
          {checks.map(({label,hint})=><li key={label} data-done={!hint}>
            <span aria-hidden="true">{hint ? "!" : "✓"}</span>{hint || label+" complete"}
          </li>)}
        </ul>
        <div className="draft-actions">
          {discard===item.id ? <>
            <button type="button" onClick={()=>{store.remove(item.id);reset();}}>Confirm discard</button>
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
