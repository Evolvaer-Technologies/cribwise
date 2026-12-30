import Link from "next/link";
import "./route-state.css";

type State = "missing" | "error" | "loading";

export function RouteState({ state, title, retry }: {
  state: State;
  title: string;
  retry?: () => void;
}) {
  const loading = state === "loading";
  return <div className="landing cw-home">
    <section className="cw-wrap route-state" data-state={state}>
      <svg viewBox="0 0 240 154" aria-hidden="true">
        <circle cx="112" cy="75" r="72" fill="#ffda51" />
        <path d="M15 142V91l41-35 41 35v51Z" fill="#ff79a8"/>
        <path d="M62 142V67l61-51 61 51v75Z" fill="#304ffe"/>
        <path d="M32 103h17v39H32zM86 76h20v22H86zm33 0h20v22h-20zm-30 39h23v27H89z" fill="white"/>
        <g stroke="#12121b" strokeWidth="7" strokeLinecap="round" fill="none">
          <circle cx="179" cy="95" r="34" fill="#e8f0ff" />
          {loading ? <path d="M179 75v20l13 8"/> : state === "missing"
            ? <path d="m204 120 25 25M169 85a10 10 0 1 1 15 9q-5 2-5 6m0 12v1"/>
            : <path d="M179 78v20m0 13v1"/>}
        </g>
      </svg>
      {loading ? <div role="status">
        <p>{title}</p>
        <div className="route-progress" aria-hidden="true" />
      </div> : <>
        <p className="cw-kicker">{state === "missing" ? "404 · Page not found" : "Something went wrong"}</p>
        <h1>{title}</h1>
        <p>{state === "missing" ? "Check the link or explore homes from here." : "Try loading this page again or return to the homepage."}</p>
        <div className="route-actions">
          {retry ? <button className="cw-pill blue" onClick={retry}>Try again</button> :
            <Link className="cw-pill blue" href="/houses">Browse homes →</Link>}
          <Link href="/">Back to home</Link>
        </div>
      </>}
    </section>
  </div>;
}
