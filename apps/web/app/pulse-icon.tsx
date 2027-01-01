import type { PulseCategory } from "@evolvaer/contracts";

const paths = {
  pulse:"M2 12h5l3-9 4 18 3-9h5",
  save:"M5 3h14v18l-7-5-7 5z",
  saved:"M5 3h14v18l-7-5-7 5z M9 9l2 2 4-4",
  compare:"M3 4h7v16H3zM14 4h7v16h-7z",
  added:"M3 12l6 6L21 5",
  home:"M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9",
  calendar:"M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4",
  price:"M9 3h6m-7 7h6m0 10H5c5-4 0-17 6-17M17 10v7m-3-3 3 3 3-3",
  eye:"M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  unseen:"M12 3a9 9 0 1 0 9 9M21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  play:"M7 4v16l13-8z",
  pause:"M7 4v16M17 4v16",
  close:"M5 5l14 14M19 5 5 19",
  bell:"M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20h4",
  back:"M20 12H4m7-7-7 7 7 7",
  next:"M4 12h16m-7-7 7 7-7 7",
  share:"M12 15V3m-5 5 5-5 5 5M5 11H3v10h18V11h-2",
  link:"M10 13a5 5 0 0 1 0-7l2-2a5 5 0 0 1 7 7l-1 1M14 11a5 5 0 0 1 0 7l-2 2a5 5 0 0 1-7-7l1-1",
  hide:"M3 3l18 18M8 6Q16 3 22 12l-3 4M5 8l-3 4q6 9 14 6",
  pin:"M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  refresh:"M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  edit:"M4 15 16 3l5 5L9 20l-6 1zM13 6l5 5",
};

export const categoryIcons: Record<PulseCategory,keyof typeof paths> = {
  "Property walkthrough":"play", "Viewing opportunity":"eye", "New availability":"calendar",
  "Future availability":"calendar", "Price reduction":"price", "Local area highlight":"pin",
  "Property feature":"home", "Renovation update":"edit", "General update":"pulse",
};

export function PulseIcon({name,label}:{name:keyof typeof paths;label:string}) {
  return <span className="pulse-icon" title={label}>
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]}/>
    </svg>
    <span className="sr-only">{label}</span>
  </span>;
}
