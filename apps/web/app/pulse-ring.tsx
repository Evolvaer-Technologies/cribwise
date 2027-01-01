import Image from "next/image";
import "./pulse-ring.css";

export function PulseRing({photo, count=1, unseen}:{
  photo?:string; count?:number; unseen:number;
}) {
  const angle=360/Math.max(count,1);
  return <span className="pulse-status-ring" aria-hidden="true" data-viewed={!unseen}
    style={{background:count<=1?"currentColor":
      `repeating-conic-gradient(currentColor 0deg ${angle-5}deg,transparent ${angle-5}deg ${angle}deg)`}}>
    <span className="pulse-status-photo">
      {photo ? <Image src={photo} alt="" width={160} height={160}/> :
        <svg viewBox="0 0 80 80" fill="none" stroke="var(--text)" strokeWidth="3">
          <path d="M16 38 40 18l24 20M23 33v28h34V33M34 61V43h12v18"/>
        </svg>}
    </span>
    {unseen>0&&<b>{unseen}</b>}
  </span>;
}
