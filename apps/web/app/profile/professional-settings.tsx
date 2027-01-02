import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ClaimPanel } from "../account/claim-panel";
import type { ClaimSummary } from "../account/claim-summary";
import type { ContributorProfile } from "./contributor-role";

export function ProfessionalSettings({role,verification,claims,unavailable,editName}:{
  role:"landlord"|"agent"; verification?:ContributorProfile; claims:ClaimSummary|null;
  unavailable:boolean; editName:(button:HTMLButtonElement)=>void;
}) {
  const [name,setName]=useState("");
  const [area,setArea]=useState("");
  const [intro,setIntro]=useState("");
  const agency=role==="agent";
  const editor=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    if (!agency) return;
    function openAgency() {
      if (location.hash !== "#business-profile" || !editor.current) return;
      editor.current.open=true;
      editor.current.querySelector("summary")?.focus({preventScroll:true});
      document.getElementById("business-profile")?.scrollIntoView({block:"start"});
    }
    openAgency();
    window.addEventListener("hashchange",openAgency);
    return ()=>window.removeEventListener("hashchange",openAgency);
  },[agency]);
  return <section className="pro-settings" aria-label="Professional settings">
    <nav aria-label="Account settings">
      <button type="button" onClick={event=>editName(event.currentTarget)} aria-haspopup="dialog">Edit display name</button>
      <a href="#business-profile">{agency ? "Agency profile" : "Business profile"} ↓</a>
      <Link href="/notifications#delivery-settings">Notification preferences →</Link>
    </nav>
    <div className="professional-overview">
      {verification?.role===role ? <ClaimPanel verification={verification.verificationStatus} claims={claims}/> :
        <p role="status">{unavailable || verification ? "Review progress unavailable. Reload to retry." : "Loading review progress…"}</p>}
      <section className="business-preview" id="business-profile" aria-labelledby="business-title">
        <h2 id="business-title">{agency ? "Agency profile" : "Business profile"}</h2>
        <p>Private preview · Clears when you leave this page.</p>
        <div className="business-card">
          <span aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "K"}</span>
          <div><strong>{name.trim() || (agency ? "Your agency" : "Your business")}</strong>
            <p>{agency ? "Property agent" : "Landlord"}{area.trim() && " · "+area.trim()}</p></div>
          {intro.trim() && <p>{intro.trim()}</p>}
        </div>
        {agency && <p>This preview doesn’t change your personal display name or verify your agency.</p>}
        <details ref={editor}>
          <summary>Edit preview</summary>
          <label>{agency ? "Agency name" : "Trading name"}<input maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
          <label>Service area<input maxLength={80} value={area} onChange={e=>setArea(e.target.value)}/></label>
          <label>Introduction<textarea rows={3} maxLength={240} value={intro} onChange={e=>setIntro(e.target.value)}/></label>
          <button type="button" disabled={!name && !area && !intro} onClick={()=>{setName("");setArea("");setIntro("");}}>Clear preview</button>
        </details>
      </section>
    </div>
  </section>;
}
