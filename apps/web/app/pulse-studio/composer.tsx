import { useEffect, useState } from "react";
import { pulseCategories, type PulseCategory, type PulseDraft, type PulseRecord, type PulseService } from "@evolvaer/contracts";
import { MediaEditor, type Files } from "./media";
import { realPublishingEnabled, windowFor, audience, proposal, type Professional, type Property } from "./service";
import { PulseHomeStatus } from "../pulse-home-status";
import { listingPhoto } from "../houses/catalog";
import { LocalTime } from "./management";
import { PulseViewer } from "./viewer";

type Scenario = Parameters<PulseService["publish"]>[1];
export function Composer({initial,property,role,rows,files,service,done}:{
  initial:PulseDraft; property:Property;role:Professional;rows:PulseRecord[];files:Files;service:PulseService;
  done:(rows?:PulseRecord[])=>void;
}) {
  const [draft,set]=useState(initial);
  const [step,setStep]=useState<"edit"|"preview"|"review">("edit");
  const [saving,setSaving]=useState(false);
  function navigate(next:typeof step) {
    setStep(next);
    requestAnimationFrame(()=>{
      const panel=document.getElementById("pulse-"+next);
      panel?.focus({preventScroll:true});
      panel?.scrollIntoView({block:"start"});
    });
  }
  const [selected,select]=useState(0);
  const [busy,processing]=useState(false);
  const [error,fail]=useState("");
  const [rights,permit]=useState(false);
  const [reviewed,review]=useState(false);
  const [confirmed,confirmChange]=useState(false);
  const [scenario,simulate]=useState<Scenario>("success");
  const [segment,choose]=useState(0);
  const [suggest,offer]=useState(false);
  const [online,connect]=useState(true);
  const dirty=draft!==initial;
  useEffect(()=>{
    const sync=()=>connect(navigator.onLine);
    sync();
    window.addEventListener("online",sync);window.addEventListener("offline",sync);
    return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
  },[]);
  useEffect(()=>{
    if(!dirty) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    const link=(e:MouseEvent)=>{
      if(e.target instanceof Element && e.target.closest("a[href]") && !window.confirm("Discard unsaved Pulse changes?")){
        e.preventDefault(); e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload",warn); document.addEventListener("click",link,true);
    return ()=>{window.removeEventListener("beforeunload",warn); document.removeEventListener("click",link,true);};
  },[dirty]);
  function patch(values:Partial<PulseDraft>) {
    set(previous=>({...previous,...values}));review(false);fail("");
    if ("detail" in values || "category" in values) confirmChange(false);
  }
  const {home}=property;
  const [label,kind]=pulseCategories[draft.category];
  const change=proposal(draft,confirmed);
  const example=audience[segment];
  const timing=windowFor(draft,Date.now());
  const duplicate=rows.some(r=>r.id!==draft.id && r.listingId===home.id && draft.caption.trim() &&
    r.caption.trim().toLowerCase()===draft.caption.trim().toLowerCase());
  const mismatch=[...draft.caption.matchAll(/£([\d.]+)/g)].some(m=>Number(m[1])!==home.rent) ||
    [...draft.caption.matchAll(/(\d+)\s*bed/gi)].some(m=>Number(m[1])!==home.beds);
  const caption="Take a look at "+home.name+" in "+home.area+".";
  const tags=home.beds+" bedrooms · "+property.type;
  const describe=(kind:string)=> (kind==="photo"?"Photo":"Video")+" of "+home.name+" · describe the visible features";
  async function submit(publish:boolean) {
    if (saving || busy) return;
    setSaving(true);
    fail("");
    try {
      if (publish && !navigator.onLine) throw Error("Offline. Save a draft and try again when connected.");
      if (publish && draft.media.some(m=>m.id!=="sample" && !files.has(m.id))) throw Error("Reselect missing local media.");
      if (publish && draft.media.some(m=>m.alt.includes("describe the visible features"))) throw Error("Replace the Kriby placeholder with a description of what is shown.");
      const result = publish
        ? service.publish({draft,change,rights,reviewed},scenario)
        : service.save(draft);
      done(await result);
    } catch (e) {
      fail(e instanceof Error?e.message:"Unable to save. Try again.");
    } finally {
      setSaving(false);
    }
  }
  return <div className="pulse-columns pulse-composer" data-step={step}>
    <div className="compose-jump" role="group" aria-label="Pulse editor">
      <button aria-pressed={step==="edit"} aria-controls="pulse-edit" onClick={()=>navigate("edit")} aria-label="Edit update">Edit</button>
      <button aria-pressed={step==="preview"} aria-controls="pulse-preview" onClick={()=>navigate("preview")} aria-label="Renter preview">Preview</button>
      <button aria-pressed={step==="review"} aria-controls="pulse-review" onClick={()=>navigate("review")}>Review</button>
    </div>
    <div className="pulse-stack" aria-busy={saving}>
    <div className="pulse-stack" inert={saving} id="pulse-edit" tabIndex={-1}>
      <section className="compose-home">
        <PulseHomeStatus imageUrl={home.origin==="demo"?listingPhoto(home.image):undefined} size="compact" variant="property"/>
        <div>
          <small>Example · {role==="agent"?"Representation":"Ownership"} verified</small>
          <h2>{home.name}</h2>
          <span>{home.area} · £{home.rent}/wk</span>
        </div>
      </section>
      <MediaEditor {...{draft,patch,files,selected,select,setProcessing:processing}} processing={busy}/>
      <section>
        <h2>What’s new?</h2>
        <label>Category<select value={draft.category} onChange={e=>patch({category:e.target.value as PulseCategory,detail:""})}>
          {Object.keys(pulseCategories).map(c=><option key={c}>{c}</option>)}</select></label>
        <label>{label}<input type={kind} step={kind==="number"?".01":undefined} maxLength={140} value={draft.detail}
          onChange={e=>patch({detail:e.target.value})}/></label>
        {change.kind!=="temporary" && <label><input type="checkbox" checked={confirmed} onChange={e=>confirmChange(e.target.checked)}/>
          I confirm this proposed {change.kind} change for review only. No permanent update.</label>}
        <label>Caption<textarea rows={3} value={draft.caption} maxLength={500} onChange={e=>patch({caption:e.target.value})}/></label>
        <label>Property tags<input maxLength={120} value={draft.tags} onChange={e=>patch({tags:e.target.value})}/></label>
        {duplicate && <p role="alert">Possible duplicate for this property. Check previous updates.</p>}
        {mismatch && <p role="alert">Check the caption against the advertised rent and bedroom count.</p>}
        <button onClick={()=>offer(!suggest)}>✦ Ask Kriby</button>
        {suggest && <div className="pulse-hint"><b>Local suggestions · No media analysis</b>
          <p>General update · {caption} {tags}</p>
          {draft.media.length>0 && <p>Accessibility template · {describe(draft.media[0].kind)}</p>}
          <button onClick={()=>{
            patch({category:"General update",detail:"Property update",caption,tags,
              media:draft.media.map(m=>({...m,alt:m.alt||describe(m.kind)}))});offer(false);
          }}>Apply suggestions and edit</button></div>}
      </section>
      <details className="compose-options"><summary>Example audience & test outcome</summary>
        <label>Illustrative data only<select value={segment} onChange={e=>choose(Number(e.target.value))}>
          {["Example rental intentions","Insufficient data","No matches","Unavailable"].map((name,i)=><option value={i} key={name}>{name}</option>)}</select></label>
        {example.state==="example"?Object.entries(example.counts).map(([key,count])=>
          <label key={key}>{key} · {count}<progress max={30} value={count}/></label>):
          <p role="status">{{insufficient:"Too little data to estimate.",none:"No matching intentions.",unavailable:"Estimate unavailable."}[example.state]}</p>}
        <p>Example counts only. No renter data or targeting controls.</p>
        <label>Test outcome<select value={scenario} onChange={e=>simulate(e.target.value as Scenario)}>
          <option value="success">Success</option><option value="failure">Processing failure</option>
          <option value="report">Content reported</option><option value="restrict">Moderation restriction</option></select></label>
      </details>
      <button className="compose-next pulse-primary" onClick={()=>navigate("preview")}>Preview update →</button>
    </div>
      <section id="pulse-review" tabIndex={-1}>
        <h2>{realPublishingEnabled?"Review publication":"Review & simulate"}</h2>
        <div className="compose-summary">
          <PulseHomeStatus imageUrl={home.origin==="demo"?listingPhoto(home.image):undefined} size="compact" variant="property"/>
          <div><strong>{home.name}</strong><p>{draft.category} · {draft.media.length} {draft.media.length===1?"item":"items"}</p></div>
        </div>
        {saving && <p role="status">Saving…</p>}
        <details className="compose-options">
          <summary>Schedule & expiry{draft.schedule||draft.until?" · Custom":" · Up to 7 days"}</summary>
        <label>Schedule (local time, optional)<input type="datetime-local" value={draft.schedule} onChange={e=>patch({schedule:e.target.value})}/></label>
        <label>End earlier (optional)<input type="datetime-local" value={draft.until} onChange={e=>patch({until:e.target.value})}/></label>
        <p>Up to seven days. Viewing deadlines end a Pulse automatically.</p>
        </details>
        <div className="studio-window">
          <span>Starts {draft.schedule ? <LocalTime at={timing.start}/> : "on publication"}</span>
          <span>Estimated expiry · {timing.expires>timing.start ? <LocalTime at={timing.expires}/> : "Check dates"}</span>
        </div>
        <label><input type="checkbox" checked={rights} onChange={e=>permit(e.target.checked)}/> I have permission to show this media. No private, discriminatory or inappropriate content.</label>
        <label><input type="checkbox" checked={reviewed} onChange={e=>review(e.target.checked)}/> I checked the current listing and all claims for accuracy.</label>
        {!online && <p role="status">Offline · You can still save a draft.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="pulse-actions">
          <button className="pulse-primary" disabled={busy||saving||!online} onClick={()=>submit(true)}>{realPublishingEnabled ? "Submit for publication" : "Simulate publication"}</button>
          <button disabled={busy||saving} onClick={()=>submit(false)}>Save draft</button>
          <button disabled={busy||saving} onClick={()=>{if(!dirty||window.confirm("Discard unsaved Pulse changes?")) done();}}>Cancel</button>
        </div>
      </section>
    </div>
    <PulseViewer {...{draft,property,role,files}} selection={{index:selected,select}}/>
  </div>;
}
