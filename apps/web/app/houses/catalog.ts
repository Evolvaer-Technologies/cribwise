import { examples, type House } from "@evolvaer/client/examples";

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
  verifiedContributor?: boolean;
  source: keyof typeof sources;
  image: number;
  listingUrl?: string;
  imageUrl?: string;
  move: string;
};

const interiors = ["/demo/bedroom.png", "/demo/kitchen.png", "/demo/studio-v2.png", "/demo/ensuite-v2.png"];

export function listingPhoto(image: number) {
  return interiors[image - 6] ?? `/houses/${image}.png`;
}

export const catalog: Listing[] = [
  { ...examples[0], id:"oak", beds:5, garden:true, source:"Rightmove", image:0, move:"Sep 2027" },
  { ...examples[1], id:"mill", beds:4, garden:false, source:"Amber", image:1, move:"Sep 2027" },
  { origin:"demo", id:"harbour", name:"Harbour Loft", area:"Harbourside, Bristol", beds:2, garden:false, rent:198, bills:0, commute:"8 min cycle", weeks:52, deposit:550, source:"OpenRent", image:4, move:"Sep 2027" },
  { origin:"demo", id:"kelvin", name:"Kelvin Court", area:"West End, Glasgow", beds:3, garden:false, rent:148, bills:16, commute:"9 min subway", weeks:51, deposit:350, source:"SpareRoom", image:6, move:"Jul 2027" },
  { origin:"demo", id:"maple", name:"Maple House", area:"Selly Oak, Birmingham", beds:5, garden:true, rent:112, bills:18, commute:"11 min walk", weeks:51, deposit:225, source:"StuRents", image:2, move:"Oct 2027" },
  { origin:"demo", id:"wilmslow", name:"Wilmslow Road Semi", area:"Withington, Manchester", beds:4, garden:true, rent:135, bills:0, commute:"18 min bus", weeks:51, deposit:300, source:"SpareRoom", image:2, move:"Sep 2027" },
  { origin:"demo", id:"moss", name:"Moss Lane House", area:"Moss Side, Manchester", beds:6, garden:true, rent:118, bills:20, commute:"15 min walk", weeks:44, deposit:200, source:"StuRents", image:3, move:"Jul 2027" },
  { origin:"demo", id:"quay", name:"Quay Studios", area:"Manchester city centre", beds:1, garden:false, rent:185, bills:0, commute:"6 min walk", weeks:51, deposit:400, source:"Unite Students", image:4, move:"Sep 2027" },
  { origin:"demo", id:"rusholme", name:"Rusholme Flat", area:"Rusholme, Manchester", beds:3, garden:false, rent:139, bills:0, commute:"10 min walk", weeks:44, deposit:250, source:"OpenRent", image:5, move:"Aug 2027" },
  { origin:"demo", id:"sefton", name:"Sefton Place", area:"Aigburth, Liverpool", beds:3, garden:true, rent:119, bills:0, commute:"16 min train", weeks:44, deposit:250, source:"Amber", image:3, move:"Jun 2027" },
  { origin:"demo", id:"tyne", name:"Tyne View", area:"Ouseburn, Newcastle", beds:2, garden:false, rent:134, bills:12, commute:"14 min walk", weeks:52, deposit:300, source:"Rightmove", image:1, move:"Aug 2027" },
  { origin:"demo", id:"millbrook", name:"Millbrook Cottage", area:"Beeston, Nottingham", beds:2, garden:true, rent:138, bills:0, commute:"17 min tram", weeks:51, deposit:320, source:"OpenRent", image:7, move:"Sep 2027" },
  { origin:"demo", id:"birch", name:"Birch Terrace", area:"Hulme, Manchester", beds:4, garden:true, rent:124, bills:16, commute:"13 min walk", weeks:51, deposit:250, source:"Rightmove", image:2, move:"Sep 2027" },
  { origin:"demo", id:"oxford", name:"Oxford Road Rooms", area:"Oxford Road, Manchester", beds:2, garden:false, rent:160, bills:0, commute:"5 min walk", weeks:44, deposit:350, source:"Amber", image:4, move:"Aug 2027" },
  { origin:"demo", id:"peel", name:"Peel Park Flat", area:"Salford", beds:3, garden:false, rent:127, bills:12, commute:"8 min walk", weeks:44, deposit:300, source:"SpareRoom", image:1, move:"Sep 2027" },
  { origin:"demo", id:"elm", name:"Elm Grove", area:"Fallowfield, Manchester", beds:5, garden:true, rent:133, bills:0, commute:"19 min bus", weeks:51, deposit:350, source:"OpenRent", image:0, move:"Jul 2027" },
  { origin:"demo", id:"park", name:"Park View", area:"Withington, Manchester", beds:4, garden:true, rent:130, bills:14, commute:"22 min bus", weeks:44, deposit:200, source:"StuRents", image:5, move:"Sep 2027" },
  { origin:"demo", id:"canal", name:"Canal Court", area:"Salford Quays", beds:2, garden:false, rent:154, bills:0, commute:"21 min bus", weeks:51, deposit:400, source:"Unite Students", image:3, move:"Aug 2027" },
  { origin:"demo", id:"rowan", name:"Rowan Terrace", area:"Headingley, Leeds", beds:4, garden:true, rent:126, bills:14, commute:"12 min walk", weeks:44, deposit:250, source:"Rightmove", image:0, move:"Aug 2027" },
  { origin:"demo", id:"victoria", name:"Victoria Mews", area:"Canton, Cardiff", beds:4, garden:true, rent:122, bills:15, commute:"10 min cycle", weeks:44, deposit:275, source:"SpareRoom", image:5, move:"Jul 2027" },
  { origin:"demo", id:"meadow", name:"Meadow Lane", area:"Crookes, Sheffield", beds:6, garden:true, rent:99, bills:19, commute:"20 min bus", weeks:51, deposit:195, source:"StuRents", image:0, move:"Oct 2027" },
  { origin:"demo", id:"leith", name:"Leith Walk Studio", area:"Leith, Edinburgh", beds:1, garden:false, rent:205, bills:0, commute:"13 min tram", weeks:52, deposit:600, source:"Amber", image:8, move:"Jun 2027" },
  { origin:"demo", id:"regent", name:"Regent Gardens", area:"Clarendon Park, Leicester", beds:3, garden:true, rent:115, bills:10, commute:"7 min walk", weeks:44, deposit:230, source:"Rightmove", image:2, move:"Aug 2027" },
  { origin:"demo", id:"hove", name:"Palmeira Court", area:"Hove, Brighton", beds:2, garden:false, rent:194, bills:22, commute:"12 min bus", weeks:51, deposit:495, source:"OpenRent", image:6, move:"Sep 2027" },
  { origin:"demo", id:"meridian", name:"Meridian Wharf", area:"Greenwich, London", beds:3, garden:false, rent:235, bills:20, commute:"18 min train", weeks:52, deposit:700, source:"SpareRoom", image:1, move:"Jul 2027" },
  { origin:"demo", id:"cedar", name:"Cedar Lodge", area:"Earley, Reading", beds:4, garden:true, rent:159, bills:0, commute:"14 min cycle", weeks:51, deposit:425, source:"StuRents", image:3, move:"Oct 2027" },
  { origin:"demo", id:"riverside", name:"Riverside Rooms", area:"Osney, Oxford", beds:5, garden:true, rent:176, bills:18, commute:"8 min cycle", weeks:44, deposit:400, source:"Amber", image:9, move:"Jun 2027" },
  { origin:"demo", id:"ferry", name:"Ferry Lane Flat", area:"Chesterton, Cambridge", beds:2, garden:false, rent:188, bills:0, commute:"19 min walk", weeks:52, deposit:510, source:"Rightmove", image:5, move:"Aug 2027" },
  { origin:"demo", id:"minster", name:"Minster Place", area:"Clifton, York", beds:4, garden:true, rent:145, bills:13, commute:"17 min walk", weeks:51, deposit:355, source:"OpenRent", image:0, move:"Sep 2027" },
  { origin:"demo", id:"botanic", name:"Botanic Avenue", area:"Queen’s Quarter, Belfast", beds:3, garden:false, rent:107, bills:0, commute:"6 min walk", weeks:44, deposit:220, source:"SpareRoom", image:7, move:"Jul 2027" },
  { origin:"demo", id:"albert", name:"Albert Road House", area:"Southsea, Portsmouth", beds:5, garden:true, rent:129, bills:17, commute:"12 min bus", weeks:51, deposit:280, source:"StuRents", image:2, move:"Oct 2027" },
  { origin:"demo", id:"brook", name:"Brook Street Studio", area:"City Centre, Coventry", beds:1, garden:false, rent:165, bills:0, commute:"5 min walk", weeks:52, deposit:390, source:"Amber", image:4, move:"Jun 2027" },
];
