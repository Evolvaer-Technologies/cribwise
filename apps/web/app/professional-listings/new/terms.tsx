import { requirementLabels } from "@evolvaer/contracts";
import { parsePence } from "../../../lib/parse-pence";

const amenities = [requirementLabels.parking,requirementLabels.garden,requirementLabels.step_free_access,
  "Bike storage","Washing machine","Broadband"] as const;
export type Features = { amenities: (typeof amenities[number])[]; pets: string; smoking: string };
export type Terms = {
  furnishing: string; available: string; weeks: string;
  deposit: string; bills: string; estimate: string;
};
export const emptyTerms: Terms = { furnishing:"", available:"", weeks:"", deposit:"", bills:"", estimate:"" };

function Choice({label,value,options,change}:{
  label:string; value:string; options:string[]; change:(value:string)=>void;
}) {
  return <label>{label}<select value={value} onChange={event=>change(event.target.value)}>
    <option value="">Not specified</option>
    {options.map(option=><option key={option}>{option}</option>)}
  </select></label>;
}

export function PropertyFeatures({value,change}:{value:Features;change:(next:Features)=>void}) {
  return <details className="listing-options">
    <summary>Amenities and house rules</summary>
    <fieldset>
      <legend>Shared amenities</legend>
      <div className="amenity-options">
        {amenities.map(item=>{
          const chosen = value.amenities.includes(item);
          return <button type="button" key={item} aria-pressed={chosen} onClick={()=>change({...value,
            amenities:chosen ? value.amenities.filter(entry=>entry!==item) : [...value.amenities,item]})}>
            <span aria-hidden="true">{chosen ? "✓" : "+"}</span> {item}
          </button>;
        })}
      </div>
    </fieldset>
    <div className="terms-grid">
      <Choice label="Pets" options={["Allowed","By agreement","Not allowed"]} value={value.pets}
        change={pets=>change({...value,pets})}/>
      <Choice label="Indoor smoking" options={["Allowed","Not allowed"]} value={value.smoking}
        change={smoking=>change({...value,smoking})}/>
    </div>
  </details>;
}

const money = new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"});
function cost(input:string) {
  if (!input.trim()) return "Not specified";
  const minor = parsePence(input);
  return minor === null ? "Check amount" : money.format(minor/100);
}
export function validTerms(value:Terms) {
  return [value.deposit,value.estimate].every(amount=>!amount.trim() || parsePence(amount)!==null)
    && validWeeks(value.weeks);
}

function validWeeks(input:string) {
  return !input || (/^\d+$/.test(input) && Number.isSafeInteger(Number(input)) && Number(input)>0);
}

function duration(input:string) {
  if (!input) return "Not specified";
  if (!validWeeks(input)) return "Check duration";
  return Number(input)+(Number(input)===1 ? " week" : " weeks");
}
function Amount({label,value,change}:{label:string;value:string;change:(next:string)=>void}) {
  const invalid = cost(value)==="Check amount";
  return <label>{label}<input type="text" inputMode="decimal" maxLength={14} placeholder="Not specified"
    aria-invalid={invalid} value={value} onChange={event=>change(event.target.value)}/>
    {invalid && <small>Enter pounds with up to two decimal places.</small>}
  </label>;
}

export function OfferTerms({label,value,change}:{label:string;value:Terms;change:(next:Terms)=>void}) {
  return <details className="listing-options">
    <summary>{label} · Tenancy and costs</summary>
    <div className="terms-grid">
      <Choice label="Furnishing" options={["Furnished","Part furnished","Unfurnished"]}
        value={value.furnishing} change={furnishing=>change({...value,furnishing})}/>
      <label>Available from<input type="date" value={value.available}
        onChange={event=>change({...value,available:event.target.value})}/></label>
      <label>Minimum tenancy (weeks)<input type="text" inputMode="numeric" maxLength={5} placeholder="Not specified"
        value={value.weeks} aria-invalid={duration(value.weeks)==="Check duration"}
        onChange={event=>change({...value,weeks:event.target.value})}/>
        {duration(value.weeks)==="Check duration" && <small>Enter a positive whole number.</small>}
      </label>
      <Amount label="Refundable deposit (£)" value={value.deposit} change={deposit=>change({...value,deposit})}/>
      <Choice label="Bills" options={["Included","Partly included","Excluded"]} value={value.bills}
        change={bills=>change({...value,bills,estimate:""})}/>
      {(value.bills==="Excluded" || value.bills==="Partly included") &&
        <Amount label="Estimated extra bills (£/month)" value={value.estimate} change={estimate=>change({...value,estimate})}/>}
    </div>
  </details>;
}

export function TermsReview({value,preview=false}:{value:Terms;preview?:boolean}) {
  const amount = (input:string)=>preview && parsePence(input)===null ? "Not specified" : cost(input);
  const extra = value.bills==="Excluded" || value.bills==="Partly included";
  return <dl className="terms-review">
    <div><dt>Furnishing</dt><dd>{value.furnishing || "Not specified"}</dd></div>
    <div><dt>Available from</dt><dd>{value.available ?
      new Date(value.available+"T00:00:00Z").toLocaleDateString("en-GB",{dateStyle:"medium",timeZone:"UTC"}) : "Not specified"}</dd></div>
    <div><dt>Minimum stay</dt><dd>{preview && !validWeeks(value.weeks) ? "Not specified" : duration(value.weeks)}</dd></div>
    <div><dt>Refundable deposit</dt><dd>{amount(value.deposit)}</dd></div>
    <div><dt>Bills</dt><dd>{value.bills || "Not specified"}</dd></div>
    {extra && <div><dt>Extra bills (est. / month)</dt><dd>{amount(value.estimate)}</dd></div>}
  </dl>;
}
