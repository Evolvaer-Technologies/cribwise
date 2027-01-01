import { useId } from "react";
import { homeOutline, homePath, type HomeStatusProps } from "@evolvaer/design-tokens/pulse-home";
import "./pulse-home-status.css";

// The enclosing link/button owns interaction and the accessible property label.
export function PulseHomeStatus(props: HomeStatusProps & {imageUrl?:string}) {
  const clip = "pulse-home-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const {unseen,segments,dash} = homeOutline(props);
  const create = props.variant==="create";
  return <span className="pulse-home" data-size={props.size??"default"} aria-hidden="true">
    {props.imageUrl && !create && <img src={props.imageUrl} alt="" loading="lazy" decoding="async"
      style={{clipPath:`url(#${clip})`}}/>}
    <svg viewBox="0 0 100 100" fill="none" strokeWidth="3" strokeLinecap="round">
      <defs>
        <clipPath id={clip} clipPathUnits="objectBoundingBox">
          <path d={homePath} transform="scale(.01)"/>
        </clipPath>
      </defs>
      {create ? <>
        <path d={homePath} stroke="var(--kw-action)" strokeDasharray="8 7.3" fill="var(--kw-surface)"/>
        <circle cx="50" cy="56" r="19" fill="var(--yellow)"/>
        <path d="M40 56h20M50 46v20" stroke="var(--ink)" strokeWidth="4"/>
      </> : segments.length>1 && unseen>0 ? segments.map(({viewed,offset},i)=>
        <path key={i} d={homePath} stroke={viewed?"var(--pulse-viewed)":"var(--kw-action)"}
          strokeDasharray={dash.join(" ")} strokeDashoffset={offset}/>
      ) : <path d={homePath} stroke={unseen?"var(--kw-action)":"var(--pulse-viewed)"}/>}
    </svg>
    {unseen>0 && <b>{unseen>99?"99+":unseen}</b>}
  </span>;
}
