import { z } from "zod";
import {PropertyTargetSchema} from "@evolvaer/contracts";
import {createIdentityResolver,normaliseAddress,parseUKAddress,type IdentityRecord} from "@evolvaer/property-core";
import {usableListingUrl} from "./listing-url";

export const level=PropertyTargetSchema.shape.level;
const audience=z.enum(["private","public","group"]);
export const tagView=z.strictObject({
  propertyId:z.uuid().nullable(),level,offerId:z.uuid().nullable(),audience,unresolved:z.string().max(160).nullable(),
});
export type TagInput={confirmed:true;level:z.infer<typeof level>} & (
  {propertyId:string;canonicalId:string;offerId?:string;audience:z.infer<typeof audience>}|
  {unresolved:string;audience:"private"}
);
export const target=PropertyTargetSchema.extend({
  canonical_id:z.uuid(),scope_id:z.uuid(),visibility:z.enum(["public","private","group_shared"]),
  offers:z.array(z.strictObject({id:z.uuid(),listing_id:z.uuid().nullable(),name:z.string().nullable(),listing_url:z.string().nullable()})),
});
export type Target=z.infer<typeof target>;
export const catalogue=z.array(z.strictObject({propertyId:z.uuid(),listingId:z.uuid().optional(),label:z.string().optional(),
  address:z.string().optional(),postcode:z.string().optional()})).max(500);
type Catalogue=z.infer<typeof catalogue>;
export type Lookup={source:"search"|"address"|"saved"|"import";value:string;level:Target["level"]};
type Choice={row:Target;label:string;offerId?:string};

function addressOf(display:Catalogue[number]){
  const parsed=parseUKAddress(display.address??"");
  return {...parsed,postcode:display.postcode??parsed.postcode};
}

// Only reviewed public display addresses enter matching. Resolve each partition
// independently. Never use a building match as a unit match.
function addressMatches(rows:Target[],directory:Catalogue,text:string){
  const query=parseUKAddress(text);
  const input=normaliseAddress(query);
  const partitions=new Map<string,IdentityRecord[]>();
  for(const row of rows){
    if(row.visibility!=="public")continue;
    const display=directory.find(d=>d.propertyId===row.id);
    if(!display)continue;
    const address=addressOf(display);
    const actual=normaliseAddress(address);
    if((input.unit&&input.unit!==actual.unit)||(input.buildingNumber&&input.buildingNumber!==actual.buildingNumber)
      ||(input.postcode&&input.postcode!==actual.postcode)||(input.street&&input.street!==actual.street)) continue;
    const items=partitions.get(row.scope_id)??[];
    items.push({id:row.id,level:row.level,scopeId:row.scope_id,visibility:{scope:"public"},
      origin:"published_listing",address,unitConfirmed:!!address.unitIdentifier});
    partitions.set(row.scope_id,items);
  }
  const matched=new Set<string>();
  for(const records of partitions.values()){
    const resolver=createIdentityResolver(records);
    const result=resolver({...records[0],id:crypto.randomUUID(),address:query,unitConfirmed:!!query.unitIdentifier});
    for(const candidate of result.candidates){
      if(candidate.decision!=="contradictory_identity" && (candidate.decision!=="no_match"||
        candidate.features.postcode===1||candidate.features.buildingNumber===1))matched.add(candidate.candidateId);
    }
  }
  return matched;
}

export function tagChoices(targets:Target[],directory:Catalogue,lookup:Lookup){
  const rows=targets.filter(row=>row.level===lookup.level);
  const matches=lookup.source==="address"?addressMatches(rows,directory,lookup.value):null;
  const result=new Map<string,Choice>();
  const value=lookup.value.trim();
  const url=lookup.source==="import"?usableListingUrl(value):undefined;
  for(const row of rows){
    const display=row.visibility==="public"?directory.find(d=>d.propertyId===row.id):undefined;
    const offers=row.offers.filter(o=>lookup.source==="import"?!!url&&!!o.listing_url&&usableListingUrl(o.listing_url)===url:
      lookup.source==="saved"?o.listing_id===value:true);
    const label=[display?.label,display?.address,display?.postcode].filter(Boolean).join(" · ")||offers.find(o=>o.name)?.name||row.level;
    if(matches&&!matches.has(row.id))continue;
    if(lookup.source==="saved"&&(!value||(!offers.length&&display?.listingId!==value)))continue;
    if(lookup.source==="import"&&!offers.length)continue;
    if(lookup.source==="search"&&![row.id,row.canonical_id,label,...offers.flatMap(o=>[o.id,o.name??""])].some(s=>s.toLowerCase().includes(value.toLowerCase())))continue;
    const previous=result.get(row.canonical_id);
    if(!previous||row.id===row.canonical_id)result.set(row.canonical_id,{row,label});
    for(const offer of offers)result.set(offer.id,{row,label:offer.name??label,offerId:offer.id});
  }
  return [...result.values()];
}
