import Image from "next/image";
import { listingPhoto } from "../houses/catalog";
import { useState } from "react";
import { pulseLimits, type PulseDraft } from "@evolvaer/contracts";
import { Asset, type Files } from "./media";
import { windowFor, type Property, type Professional } from "./service";

export function Facts({property:p}:{property:Property}) {
  return <div><strong>{p.home.name} · £{p.home.rent}/wk</strong>
    <p>{p.home.area} · {p.type} · {p.home.beds} bed · {p.bathrooms} bath</p>
    <p>{p.furnishing} · {p.home.garden?"Garden":"No garden"} · {p.availability}</p>
  </div>;
}

export function PulseViewer({draft,property,role,files,expires,selection}:{
  draft:PulseDraft;property:Property;role:Professional;files:Files;expires?:number;
  selection?:{index:number;select:(index:number)=>void};
}) {
  const [localIndex,setLocalIndex]=useState(0);
  const {index,select}=selection??{index:localIndex,select:setLocalIndex};
  const [action,show]=useState("");
  const item=draft.media[index] ?? draft.media[0];
  const end=expires ?? windowFor(draft,Date.now()).expires;
  return <aside className="pulse-view" id={selection?"pulse-preview":undefined} tabIndex={-1} aria-label="Renter preview">
    <strong>Preview · Example {role} · Verified fixture</strong>
    <div className="pulse-progress">{draft.media.map((m,i)=><button key={m.id} aria-label={"Show item "+(i+1)}
      aria-pressed={m===item} onClick={()=>select(i)}/>)}</div>
    {item ? <Asset key={item.id} item={item} files={files}/> : <div className="pulse-asset">
      {property.home.origin==="demo"&&<Image src={listingPhoto(property.home.image)} alt="" width={360} height={540}/>}
      <span>Your media will appear here</span>
    </div>}
    <div className="pulse-actions">{draft.media.map((m,i)=><button key={m.id} aria-pressed={m===item}
      onClick={()=>select(i)}>{i+1}{m.id===draft.cover?" · Cover":""}</button>)}</div>
    <small>{draft.category} · {Number.isFinite(end)?"Ends "+new Date(end).toLocaleString("en-GB"):pulseLimits.days+" days maximum"}</small>
    <h3>{property.home.name} · £{property.home.rent}/wk</h3>
    <p>{property.home.beds} bed · {property.home.area}</p>
    <p>{draft.category==="Price reduction"?"Proposed £"+draft.detail+"/wk":draft.category==="Viewing opportunity"?draft.detail.replace("T"," "):draft.detail}</p>
    <p>{draft.caption}</p><small>{draft.tags}</small>
    <details><summary>Property details</summary><Facts property={property}/></details>
    <div className="pulse-actions">{["Save","Compare","Share"].map(name=>
      <button key={name} onClick={()=>show(name+" preview only. Nothing was sent or saved.")}>{name}</button>)}</div>
    <p role="status">{action}</p>
  </aside>;
}
