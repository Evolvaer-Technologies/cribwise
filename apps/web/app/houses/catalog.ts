import { examples, type House } from "../flat-demo";

export const sources = {
  Rightmove: "https://www.rightmove.co.uk/",
  Amber: "https://amberstudent.com/",
  SpareRoom: "https://www.spareroom.co.uk/",
  StuRents: "https://sturents.com/",
  "Unite Students": "https://www.unitestudents.com/",
  OpenRent: "https://www.openrent.co.uk/",
};

export type Listing = House & {
  id: string;
  beds: number;
  garden: boolean;
  source: keyof typeof sources;
  image: number;
  listingUrl?: string;
  imageUrl?: string;
  move: string;
};

export const catalog: Listing[] = [
  { ...examples[0], id:"oak", beds:5, garden:true, source:"Rightmove", image:0, move:"Sep 2027" },
  { ...examples[1], id:"mill", beds:4, garden:false, source:"Amber", image:1, move:"Sep 2027" },
  { id:"wilmslow", name:"Wilmslow Road Semi", area:"Withington", beds:4, garden:true, rent:135, bills:0, commute:"18 min bus", weeks:51, deposit:300, source:"SpareRoom", image:2, move:"Sep 2027" },
  { id:"moss", name:"Moss Lane House", area:"Moss Side", beds:6, garden:true, rent:118, bills:20, commute:"15 min walk", weeks:44, deposit:200, source:"StuRents", image:3, move:"Jul 2027" },
  { id:"quay", name:"Quay Studios", area:"Manchester city centre", beds:1, garden:false, rent:185, bills:0, commute:"6 min walk", weeks:51, deposit:400, source:"Unite Students", image:4, move:"Sep 2027" },
  { id:"rusholme", name:"Rusholme Flat", area:"Rusholme", beds:3, garden:false, rent:139, bills:0, commute:"10 min walk", weeks:44, deposit:250, source:"OpenRent", image:5, move:"Aug 2027" },
  { id:"birch", name:"Birch Terrace", area:"Hulme", beds:4, garden:true, rent:124, bills:16, commute:"13 min walk", weeks:51, deposit:250, source:"Rightmove", image:2, move:"Sep 2027" },
  { id:"oxford", name:"Oxford Road Rooms", area:"Oxford Road", beds:2, garden:false, rent:160, bills:0, commute:"5 min walk", weeks:44, deposit:350, source:"Amber", image:4, move:"Aug 2027" },
  { id:"peel", name:"Peel Park Flat", area:"Salford", beds:3, garden:false, rent:127, bills:12, commute:"8 min walk", weeks:44, deposit:300, source:"SpareRoom", image:1, move:"Sep 2027" },
  { id:"elm", name:"Elm Grove", area:"Fallowfield", beds:5, garden:true, rent:133, bills:0, commute:"19 min bus", weeks:51, deposit:350, source:"OpenRent", image:0, move:"Jul 2027" },
  { id:"park", name:"Park View", area:"Withington", beds:4, garden:true, rent:130, bills:14, commute:"22 min bus", weeks:44, deposit:200, source:"StuRents", image:5, move:"Sep 2027" },
  { id:"canal", name:"Canal Court", area:"Salford Quays", beds:2, garden:false, rent:154, bills:0, commute:"21 min bus", weeks:51, deposit:400, source:"Unite Students", image:3, move:"Aug 2027" },
];

export const savedKey = "cribwise-saved-houses";
export const trayKey = "cribwise-compare-houses";

export function readHouseIds(key: string, listings: Listing[]): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return listings.filter(item => ids.includes(item.id)).map(item => item.id);
  } catch {
    // The feed also works without browser storage.
  }
  return [];
}
