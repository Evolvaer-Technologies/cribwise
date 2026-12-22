"use client";
import { useEffect, useState } from "react";
import type { GrowthStatus } from "@evolvaer/contracts";
import { growth, growthEnabled, preferences } from "@/lib/growth";
import { useAccount } from "../account-session";

export function GrowthSettings() {
  const {profile}=useAccount();
  const [state,setState]=useState<GrowthStatus>();
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const account=profile?.userId;
  useEffect(()=>{
    if(!growthEnabled || !account) return;
    let mounted=true;
    void preferences().then(value=>{if(mounted)setState(value);}).catch(()=>{if(mounted)setNotice("Preferences unavailable.");});
    return ()=>{mounted=false;};
  },[account]);
  async function save(action:string,input:object={}) {
    if(busy) return;
    setBusy(true);
    try {
      await growth(action,input);
      setState(await preferences());
      setNotice("Preferences updated.");
    } catch {setNotice("Could not update. Check any invitation code and try again.");}
    finally {setBusy(false);}
  }
  if(!growthEnabled || !account || (state && !state.enabled && !state.analytics)) return null;
  return <section className="cw-wrap empty-area" id="measurement">
    <h2>Optional product measurement</h2>
    <p>Help us understand how people find, save and compare published homes. We count views, saves, comparison activity, calculator clicks and voluntary decisions. We link eligible purchase totals for group reporting. Participation expires after 180 days. Expired records are removed by scheduled cleanup. You can withdraw and erase your participation at any time.</p>
    <p role="status">{notice}</p>
    {state && <fieldset disabled={busy}>
      {state.enabled && <form key={String(state.analytics)+String(state.experiments)} onSubmit={event=>{
        event.preventDefault();
        const fields=new FormData(event.currentTarget);
        const code=String(fields.get("code")??"").trim();
        void save("consent",{policy:1,analytics:true,experiments:fields.has("experiments"),
          channel:fields.get("channel")??"direct",...(code?{code}:{})});
      }}>
        {!state.analytics && <>
          <label>How did you find Kribwise? <select name="channel" defaultValue="other">
            <option value="other">Prefer not to say or other</option><option value="direct">Direct</option>
            <option value="search">Search</option><option value="community">Community</option>
          </select></label>
          <p><label>Optional invitation code <input autoComplete="off" name="code" maxLength={36}/></label></p>
          <p>Using a code records the referral channel. The sender receives no account details.</p>
          <label><input required type="checkbox"/> I agree to product measurement.</label>
        </>}
        <p><label><input type="checkbox" name="experiments" defaultChecked={state.experiments}/> Include me in optional wording experiments and measure exposure.</label></p>
        <button className="button">{state.analytics?"Save experiment choice":"Enable measurement"}</button>
      </form>}
      {state.analytics && <>
        <p>Product measurement is on.</p>
        <button className="print-button" onClick={()=>void save("withdraw")}>Withdraw and erase analytics</button>
        {state.enabled && <details><summary>Invite someone privately</summary>
          <p>Share this single-use code with someone who wants it. It expires in 14 days. They can enter it in Profile when opting in.</p>
          {state.invite && <p style={{overflowWrap:"anywhere"}}><code>{state.invite}</code></p>}
          <button className="button" onClick={()=>void save("invite")}>Create or replace code</button>
          {state.invite && <button className="print-button" onClick={()=>void save("cancel_invite")}>Cancel code</button>}
        </details>}
      </>}
    </fieldset>}
  </section>;
}
