import type { Draft } from "./drafts";
import { validTerms } from "./new/terms";

export function validRent(value:string) {
  return /^\d{1,7}(?:\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
}

export function draftChecks({title,area,description,kind,rooms,rents,terms}:Omit<Draft,"id"|"features">) {
  const missing = [!title.trim() && "title", !area.trim() && "area", !description.trim() && "description"].filter(Boolean);
  const offers = kind==="rooms" ? rooms : [{rent:rents[kind],terms:terms[kind]}];
  const issues = offers.flatMap((offer,index)=>{
    const fields = [!validRent(offer.rent) && "rent", !validTerms(offer.terms) && "terms"].filter(Boolean);
    if (!fields.length) return [];
    return [(kind==="rooms" ? "Room "+(index+1)+" · " : "")+fields.join(" and ")];
  });
  return [
    {label:"Details", hint:missing.length ? "Add "+missing.join(", ") : ""},
    {label:"Rent", hint:issues.length ? "Check "+issues.join(", ") : ""},
  ];
}
