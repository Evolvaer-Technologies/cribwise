import { useEffect, useRef, useState } from "react";
import { pulseLimits, type PulseDraft, type PulseMedia } from "@evolvaer/contracts";
import { photoTypes } from "../community/post-media";

export type Files = Map<string,File>;
const videoTypes = ["video/mp4","video/webm","video/quicktime"];
export function mediaKind(file:Pick<File,"type"|"size">) {
  if (!file.size || file.size>pulseLimits.bytes) throw Error("Choose a non-empty file up to 64 MB.");
  if (photoTypes.includes(file.type)) return "photo";
  if (videoTypes.includes(file.type)) return "video";
  throw Error("Unsupported file. Choose JPEG, PNG, WebP, AVIF, MP4, WebM or MOV.");
}
export function photo(id:string):PulseMedia {
  return {id,kind:"photo",alt:"",overlay:"",zoom:1,x:50,y:50};
}
export function reorder(media:PulseMedia[],index:number,delta:number) {
  const items = [...media];
  if (items[index] && items[index+delta]) [items[index],items[index+delta]]=[items[index+delta],items[index]];
  return items;
}
async function inspect(file:File):Promise<PulseMedia> {
  const kind = mediaKind(file);
  const id = crypto.randomUUID();
  const url = URL.createObjectURL(file);
  const el = document.createElement(kind==="photo"?"img":"video");
  let timer:number|undefined;
  try {
    await new Promise<void>((resolve,reject)=>{
      const fail = () => reject(Error("Cannot decode this item. Try another file or format."));
      timer=window.setTimeout(fail,12000);
      el.onerror=fail;
      if (kind==="photo") el.onload=()=>resolve();
      else el.onloadedmetadata=()=>resolve();
      el.src=url;
    });
    if (el instanceof HTMLImageElement) return photo(id);
    const duration=el.duration;
    if (!Number.isFinite(duration) || duration<=0 || duration>pulseLimits.seconds)
      throw Error("Choose a video up to " + pulseLimits.seconds + " seconds.");
    return {id,kind:"video",duration,start:0,end:duration,muted:true,poster:0,alt:"",overlay:""};
  } finally {
    clearTimeout(timer);
    el.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export function Asset({item,files}:{item:PulseMedia;files:Files}) {
  const file=files.get(item.id);
  const [url,setUrl]=useState("");
  const video=useRef<HTMLVideoElement>(null);
  const [failed,error]=useState(false);
  useEffect(()=>{
    if (!file) return;
    const src=URL.createObjectURL(file);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  const poster=item.kind==="video"?item.poster:0;
  useEffect(()=>{if(video.current) video.current.currentTime=poster;},[poster,url]);
  const src=item.id==="sample"?"/demo/kitchen.png":url;
  return <div className="pulse-asset">
    {failed ? <p role="alert">Preview failed. Replace this file.</p> : !src ? <p>{file?"Preparing…":"Local file cleared. Remove and reselect it."}</p> :
      item.kind==="photo" ? <img src={src} alt={item.alt || "Photo preview"} onError={()=>error(true)}
        style={{objectPosition:item.x+"% "+item.y+"%", transformOrigin:item.x+"% "+item.y+"%",transform:"scale("+item.zoom+")"}}/> :
      <video ref={video} src={src} controls playsInline muted={item.muted} aria-label={item.alt || "Video preview"}
        onError={()=>error(true)} onLoadedMetadata={e=>{e.currentTarget.currentTime=item.poster;}}
        onPlay={e=>{e.currentTarget.currentTime=item.start;}}
        onTimeUpdate={e=>{const v=e.currentTarget;if(!v.paused && v.currentTime>=item.end){v.pause();v.currentTime=item.start;}}}/>}
    {item.overlay && <span>{item.overlay}</span>}
  </div>;
}

export function MediaEditor({draft,patch,files,processing,setProcessing,selected,select}:{
  selected:number; select:(index:number)=>void;
  draft:PulseDraft; patch:(changes:Partial<PulseDraft>)=>void;files:Files;processing:boolean;setProcessing:(v:boolean)=>void;
}) {
  const [error,fail]=useState("");
  const {media,cover}=draft;
  const item=media[selected];
  const picker=useRef<HTMLFieldSetElement>(null);
  useEffect(()=>{
    const node=picker.current;
    const cancel=()=>fail("Capture cancelled or camera access denied. Check permissions or use Gallery.");
    node?.addEventListener("cancel",cancel,true);
    return ()=>node?.removeEventListener("cancel",cancel,true);
  },[]);
  const current=useRef(true);
  useEffect(()=>{current.current=true;return ()=>{current.current=false;};},[]);
  function update(items:PulseMedia[],index:number) {
    patch({media:items,cover:items.some(m=>m.id===cover)?cover:items[0]?.id ?? ""});
    select(index);
  }
  async function add(list:FileList|null) {
    if (!list?.length || processing) return;
    if (list.length+media.length>pulseLimits.items) return fail("Five items maximum.");
    setProcessing(true); fail("");
    try {
      const pending:Array<[PulseMedia,File]>=[];
      for (const file of Array.from(list)) pending.push([await inspect(file),file]);
      if (!current.current) return;
      pending.forEach(([m,file])=>files.set(m.id,file));
      update([...media,...pending.map(([m])=>m)],media.length);
    } catch(e) { fail(e instanceof Error?e.message:"Unable to process file."); }
    finally { if(current.current) setProcessing(false); }
  }
  function change(values:Partial<PulseMedia>) {
    patch({media:media.map(m=>m===item?{...m,...values} as PulseMedia:m)});
  }
  return <fieldset ref={picker} disabled={processing}><legend>Photos & video · {media.length}/{pulseLimits.items}</legend>
    <div className="pulse-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add(e.dataTransfer.files);}}>
      <b>{media.length?"Add another moment":"Show renters around"}</b>
      <p>Drop files here or choose below · {pulseLimits.seconds}s max per video</p>
      <div className="compose-sources">
        {["Gallery","Take photo","Record video"].map((name,i)=><label className="pulse-picker" key={name}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            {i===0?<><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m4 18 5-5 3 3 4-5 5 6"/></>:
              i===1?<><path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/></>:
              <><rect x="2" y="5" width="13" height="14" rx="3"/><path d="m15 10 7-4v12l-7-4z"/></>}
          </svg>
          {name}
          <input type="file" multiple={!i} capture={i?"environment":undefined}
            accept={i===1?"image/*":i===2?"video/*":[...photoTypes,...videoTypes].join(",")}
            onChange={e=>{void add(e.target.files);e.target.value="";}}/></label>)}
      </div>
        {!media.some(m=>m.id==="sample") && media.length<pulseLimits.items &&
          <button onClick={()=>update([...media,photo("sample")],media.length)}>Use example photo</button>}
    </div>
    {error && <p role="alert">{error}</p>}{processing && <p role="status">Checking media…</p>}
    <div className="pulse-actions">{media.map((m,i)=><button key={m.id} aria-pressed={i===selected} onClick={()=>select(i)}>
      {i+1} · {m.kind}{m.id===cover?" · Cover":""}</button>)}</div>
    {item && <div key={item.id}>
      <div className="pulse-edit-preview"><Asset item={item} files={files}/></div>
      <label>Accessibility description<input maxLength={250} value={item.alt} onChange={e=>change({alt:e.target.value})}/></label>
      <label>Text overlay<input maxLength={80} value={item.overlay} onChange={e=>change({overlay:e.target.value})}/></label>
      {item.kind==="photo" ? <div className="pulse-actions">{(["zoom","x","y"] as const).map((key,i)=>
        <label key={key}>{["Crop zoom","Horizontal","Vertical"][i]}<input type="range" min={i?0:1} max={i?100:3} step={i?1:0.1} value={item[key]} onChange={e=>change({[key]:Number(e.target.value)})}/></label>)}</div> :
        <><label><input type="checkbox" checked={item.muted} onChange={e=>change({muted:e.target.checked})}/> Mute video</label>
          {(["start","end","poster"] as const).map((key,i)=><label key={key}>{["Trim start","Trim end","Thumbnail"][i]} · {item[key].toFixed(1)}s
            <input type="range" min={0} max={item.duration} step="any" value={item[key]} onChange={e=>change({[key]:Number(e.target.value)})}/></label>)}</>}
      <div className="pulse-actions">
        {[-1,1].map(delta=><button key={delta} disabled={!media[selected+delta]} onClick={()=>update(reorder(media,selected,delta),selected+delta)}>{delta<0?"Earlier":"Later"}</button>)}
        <button onClick={()=>patch({cover:item.id})}>Set cover</button>
        <button onClick={()=>update(media.filter(m=>m!==item),0)}>Remove</button>
      </div>
    </div>}
  </fieldset>;
}
