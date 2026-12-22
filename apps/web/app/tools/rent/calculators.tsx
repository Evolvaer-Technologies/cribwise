"use client";
import { useState } from "react";
import { livingPence, formatAmount, convertPeriod, ukFormat, translator } from "@evolvaer/contracts";

const format = ukFormat();
const message = translator(format.locale, new Map());
const pounds = (minorUnits:number) => formatAmount({currency:format.currency,minorUnits},format);
export function Calculators() {
  const [weekly,setWeekly]=useState("150");
  const [weeks,setWeeks]=useState("44");
  const [other,setOther]=useState("52");
  let rent=0;
  try {rent=livingPence(weekly);} catch { /* Show the input hint below. */ }
  const duration=Number(weeks), alternative=Number(other);
  const valid=(n:number)=>Number.isInteger(n) && n>=1 && n<=104;
  const total=rent*duration;
  return <section className="empty-area">
    <div className="actions">
      <label>{message("rentWeekly").value} (£) <input className="border rounded p-2" inputMode="decimal" value={weekly} onChange={e=>setWeekly(e.target.value)}/></label>
      <label>{message("contractWeeks").value} <input className="border rounded p-2" type="number" min="1" max="104" value={weeks} onChange={e=>setWeeks(e.target.value)}/></label>
    </div>
    <div aria-live="polite">
      {rent && valid(duration)?<>
        <p>{message("contractRent").value} <strong>{pounds(total)}</strong></p>
        <p>{message("averageMonthly").value} <strong>{pounds(convertPeriod({currency:format.currency,minorUnits:rent},"week","month").minorUnits)}</strong></p>
      </>:<p>Use a positive weekly rent with up to two decimal places and 1–104 whole weeks.</p>}
    </div>
    <h2>Compare a different contract length</h2>
    <p><label>Alternative weeks <input className="border rounded p-2" type="number" min="1" max="104" value={other} onChange={e=>setOther(e.target.value)}/></label></p>
    <output>{rent && valid(duration) && valid(alternative)
      ?"Pay up to "+pounds(Math.floor(total/alternative))+" weekly over "+alternative+" weeks to stay within the same rent total."
      :"Enter valid rent and contract lengths."}</output>
    <p>We divide the first contract total by the alternative weeks and round down to a penny.</p>
  </section>;
}
