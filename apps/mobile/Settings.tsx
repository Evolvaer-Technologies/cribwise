import { useState } from "react";
import { Linking } from "react-native";
import { Card, Copy, Button, Resource } from "./ui";
import { notifications } from "./device";
import { available, checkout, offers, type Choices } from "./billing";
import type { Services } from "./api";

export type Lock={ enabled:boolean; toggle:()=>Promise<void> };
function History({api}:{api:Services}){
  const [id,select]=useState<string>();
  return <Resource load={api.native.residences} unavailable="Household list unavailable.">
    {homes=><>
      {!homes.length && <Copy>Create a residence on the web to view its spending history.</Copy>}
      {homes.map(home=><Button key={home.id} secondary label={home.name} onPress={()=>select(home.id)}/>)}
      {id && <Resource key={id} load={()=>api.native.history(id)} unavailable="History unavailable. Check your access.">
        {months=><>
          <Copy kind="label">Recorded spending · GBP</Copy>
          {months.map(m=><Copy key={m.month}>{m.month.slice(0,7)} · {m.total===null?"No records":"£"+(m.total/100).toFixed(2)}</Copy>)}
        </>}
      </Resource>}
    </>}
  </Resource>;
}

export function Settings({api,lock,origin}:{api:Services;lock:Lock;origin:string}){
  const [message,report]=useState("");
  const [busy,wait]=useState(false);
  const [options,set]=useState<Choices>();
  const [version,reload]=useState(0);
  async function run(job:()=>Promise<string>){
    if(busy) return;
    wait(true);report("");
    try {report(await job());}
    catch {report("Action unconfirmed. Check permissions and connectivity. If you paid, restore purchases before trying to buy again.");}
    finally {wait(false);}
  }
  function buy(index?:number) {
    void run(async()=>{
      set(undefined);
      const active=await checkout(api,options && index!==undefined ? {choices:options,index}:undefined);
      reload(n=>n+1);set(undefined);
      return active?"Living Plus confirmed.":"Access pending. Restore purchases to recheck.";
    });
  }
  return <>
    {!!message && <Copy alert>{message}</Copy>}
    <Card>
      <Copy kind="headline">Device security</Copy>
      <Copy kind="note">Lock this app on return and protect offline access with the biometrics enrolled on this device.</Copy>
      <Button label={lock.enabled?"Disable biometric lock":"Enable biometric lock"} disabled={busy}
        onPress={()=>run(async()=>{await lock.toggle();return "Lock updated.";})}/>
    </Card>
    <Resource key={"push"+version} load={api.native.getPreferences} unavailable="Notification settings unavailable.">
      {prefs=><Card>
        <Copy kind="headline">Push notifications</Copy>
        <Copy>Account preference · {prefs.pushEnabled?"On":"Off"}</Copy>
        <Copy kind="note">Previews say only that an update is available. Your categories, quiet hours and email preferences stay unchanged.</Copy>
        <Button label={prefs.pushEnabled?"Register this device":"Enable notifications"} disabled={busy}
          onPress={()=>run(async()=>{await notifications(api,true);reload(n=>n+1);return "Device registered.";})}/>
        {prefs.pushEnabled && <Button label="Disable push for account" secondary disabled={busy}
          onPress={()=>run(async()=>{await notifications(api,false);reload(n=>n+1);return "Push disabled.";})}/>}
      </Card>}
    </Resource>
    <Card>
      <Copy kind="headline">Living Plus</Copy>
      <Resource key={"plan"+version} load={api.native.entitled} unavailable="Access status unavailable.">
        {active=>active?<><Copy>Active</Copy><History api={api}/></>:<Copy>No active access confirmed</Copy>}
      </Resource>
      {available ? <>
        <Copy>Twelve months of recorded household spending for your Kribwise residence. Requires a residence set up on the web.</Copy>
        <Copy kind="note">Subscriptions renew automatically at the displayed price and interval until cancelled through your store account. Manage or cancel before renewal.</Copy>
        <Button label="Check store plans" disabled={busy} onPress={()=>run(async()=>{
          set(undefined);
          const plans=await offers(api);
          const active=await api.native.entitled();
          reload(n=>n+1);
          if(active) return "Living Plus confirmed.";
          set(plans);
          return plans.packages.length?"Review your plan before purchase.":"No eligible products.";
        })}/>
        {options?.packages.map((p,i)=><Button key={p.identifier} disabled={busy}
          label={"Subscribe · "+p.product.priceString+" per "+(p.packageType==="MONTHLY"?"month":"year")} onPress={()=>buy(i)}/>)}
        <Button secondary label="Restore purchases" disabled={busy} onPress={()=>buy()}/>
        {["privacy","terms"].map(path=><Button key={path} secondary label={path==="privacy"?"Privacy policy":"Terms of use"}
          onPress={()=>run(async()=>{await Linking.openURL(origin+"/"+path);return "";})}/>)}
      </> : <Copy kind="note">Store purchases are disabled in this build.</Copy>}
    </Card>
  </>;
}
