import { useState } from "react";
import { Icon, maxPhotos, PhotoTile, photoTypes } from "../../community/post-media";

export function ListingPhotos({files, change}: {files:File[]; change?:(files:File[])=>void}) {
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);

  async function add(batch:File[]) {
    if (!change || !batch.length) return;
    if (batch.length+files.length>maxPhotos) return setError("Choose up to "+maxPhotos+" photos in total.");
    if (batch.some(file=>!photoTypes.includes(file.type) || !file.size || file.size>8*1024*1024))
      return setError("Choose JPEG, PNG, WebP or AVIF images up to 8 MB each.");
    setBusy(true);
    setError("");
    try {
      for (const file of batch) {
        const url = URL.createObjectURL(file);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
        } finally { URL.revokeObjectURL(url); }
      }
      change([...files,...batch]);
    } catch {
      setError("One of these images could not be opened. Try another photo.");
    } finally { setBusy(false); }
  }
  return <>
    {change && <>
      <p>Optional · Up to {maxPhotos} photos, 8 MB each. Photos stay in this editor and are excluded from drafts.</p>
      <label className="listing-picker"><Icon name="Photo"/> Choose photos
        <input type="file" multiple accept={photoTypes.join(",")} disabled={busy || files.length>=maxPhotos}
          onChange={event=>{
            const selected = Array.from(event.target.files ?? []);
            event.target.value="";
            void add(selected);
          }}/>
      </label>
      {busy && <p role="status">Checking photos…</p>}
      {error && <p role="alert">{error}</p>}
    </>}
    <div className="listing-photos">
      {files.map((file,index)=><div key={index}>
        <PhotoTile file={file} index={index} remove={change && !busy ? ()=>{
          change(files.filter((_,i)=>i!==index)); setError("");
        } : undefined}/>
        {change && (index===0 ? <strong>Cover photo</strong> :
          <button type="button" disabled={busy} onClick={()=>change([file,...files.filter((_,i)=>i!==index)])}>
            Make cover
          </button>)}
      </div>)}
    </div>
  </>;
}
