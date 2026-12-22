import { useEffect, useRef, useState } from "react";
import { Image, Switch, View } from "react-native";
import { randomUUID } from "expo-crypto";
import type { File } from "expo-file-system";
import { Button, Card, Copy, Field, Loading, row } from "./ui";
import { capture, map, recognize } from "./device";
import { openVault } from "./vault";
import { edit, questions, resolve, synchronize, type Change, type Draft } from "./viewings";
import { listingLink, importDraft } from "./links";
import type { Services } from "./api";

const blank:Draft={title:"",notes:"",checks:[]};
type Vault=Awaited<ReturnType<typeof openVault>>;

function CameraNote({append}:{append:(text:string)=>void}) {
  const [image,show]=useState<File|null>(null);
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  const live=useRef(true);
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  useEffect(()=>()=>{ if(image?.exists) image.delete(); },[image]);
  async function take(){
    wait(true);
    fail("");
    try {
      const file=await capture();
      if(live.current) show(file);
      else if(file?.exists) file.delete();
    } catch { fail("Camera unavailable. Enter notes by hand."); }
    finally { wait(false); }
  }
  return <>
    <Copy kind="note">Only photograph material you have permission to use. Avoid people and identity documents. The temporary image stays on this device.</Copy>
    {image ? <>
      <Image source={{uri:image.uri}} accessibilityLabel="Captured viewing note" style={{width:"100%",height:180}} resizeMode="contain"/>
      <Button secondary disabled={busy} label="I have permission · Read text on device" onPress={async()=>{
        wait(true); fail("");
        try {
          const text=await recognize(image);
          if(!text) throw Error();
          append(text); show(null);
        } catch { fail("Text unavailable. Try a clearer photo or use manual entry."); }
        finally { wait(false); }
      }} />
      <Button secondary disabled={busy} label="Discard photo" onPress={()=>{show(null);fail("");}}/>
    </> : <Button icon="camera-outline" secondary disabled={busy} label="Capture a note" onPress={take}/>}
    {!!error && <Copy alert>{error}</Copy>}
  </>;
}

export function Viewings({owner,project,api,shared,title}:{owner:string;project:string;api?:Services;shared?:string;title?:string}){
  const [rows,set]=useState<Change[]>([]);
  const [draft,update]=useState<Draft>({...blank,title:title?.slice(0,120)??""});
  const [editing,select]=useState<Change>();
  const [url,link]=useState(shared??"");
  const [address,place]=useState("");
  const [busy,wait]=useState(true);
  const [message,report]=useState("");
  const [confirm,remove]=useState("");
  const storage=useRef<Vault|null>(null);
  const running=useRef(false);
  const mounted=useRef(false);

  async function action(task:()=>Promise<void>){
    if(running.current) return;
    running.current=true;
    report(""); wait(true);
    try { await task(); }
    catch { report("Action unavailable. Check permissions or connectivity. Saved changes remain on this device."); }
    finally {
      running.current=false;
      wait(false);
      if(!mounted.current) void storage.current?.close();
    }
  }
  async function sync(db:Vault){
    set(await db.list());
    if(!api) return;
    try { await synchronize(db,api.native.viewings); report("Sync complete. Review any conflicts below."); }
    catch { report("Offline or sync unavailable. Pending changes are saved on this device."); }
    set(await db.list());
  }
  useEffect(()=>{
    mounted.current=true;
    void action(async()=>{
      const db=await openVault(project,owner,project==="demo");
      storage.current=db;
      if(mounted.current) await sync(db);
    });
    return ()=>{mounted.current=false;if(!running.current) void storage.current?.close();};
  },[]);
  function reset(){select(undefined);update(blank);remove("");}
  function save(item:Change) {
    void action(async()=>{
      const db=storage.current!;
      await db.put(item);
      reset();
      set(await db.list());
      report(project==="demo"?"Temporary example saved until you leave this screen.":"Saved on this device. Sync when connected.");
    });
  }
  if(!storage.current) return busy?<Loading/>:<Copy alert>Encrypted storage unavailable. Use a native development or beta build.</Copy>;
  return <>
    {project==="demo"?<Copy alert>Example only. Entries disappear when you leave this screen. Use fictional information.</Copy>:<Copy kind="note">Private checklist · {rows.filter(x=>x.pending).length} pending. Only saved notes and checklists sync. Photos and location are excluded.</Copy>}
    {!!message && <Copy alert>{message}</Copy>}
    {api && <Button label="Sync changes" icon="sync" disabled={busy || !!editing} onPress={()=>action(()=>sync(storage.current!))}/>}
    {api && !editing && <Card>
      <Field label="Shared listing link" value={url} maxLength={1800} autoCapitalize="none" onChangeText={link} />
      <Copy kind="note">Import only public listings you’re authorised to use. This sends the link without tracking parameters to Kribwise. Review before saving.</Copy>
      <Button secondary disabled={busy || !listingLink(url) || !!draft.title || !!draft.notes || !!draft.checks.length}
        label="Import authorised listing" onPress={()=>action(async()=>{
          update(importDraft(await api.native.preview(url)));link("");report("Unverified preview. Check the details below.");
        })}/>
    </Card>}
    <Card>
      <Copy kind="headline">{editing?"Edit viewing":"New viewing"}</Copy>
      <Field label="Viewing name" value={draft.title} editable={!busy} maxLength={120} onChangeText={title=>update({...draft,title})}/>
      {(Object.keys(questions) as Draft["checks"]).map(code=>
        <View key={code} style={{...row,minHeight:48}}>
          <Switch disabled={busy} accessibilityLabel={questions[code]} value={draft.checks.includes(code)}
            onValueChange={done=>update({...draft,checks:done?[...draft.checks,code]:draft.checks.filter(x=>x!==code)})}/>
          <Copy>{questions[code]}</Copy>
        </View>)}
      <Field label="Private notes" multiline value={draft.notes} maxLength={1400} editable={!busy}
        onChangeText={notes=>update({...draft,notes})}/>
      <CameraNote key={editing?.id??"new"} append={text=>update(old=>({...old,notes:(old.notes+"\n"+text).trim().slice(0,1400)}))}/>
      <Copy kind="note">Review recognised text and remove personal information before saving.</Copy>
      <Button label="Save on this device" disabled={busy || !draft.title.trim()} onPress={()=>
        save(edit(editing,editing?.id??randomUUID(),draft,randomUUID()))}/>
      <Button label="Clear editor" secondary disabled={busy} onPress={reset}/>
    </Card>
    {rows.filter(item=>item.document || item.conflict).map(item=><Card key={item.id}>
      <Copy kind="headline">{item.document?.title??"Deletion pending"}</Copy>
      {item.document && <Copy>{item.document.checks.length} of 6 checked · {item.pending?"Pending":"Synced"}</Copy>}
      {item.conflict ? <>
        <Copy alert>Another device changed this viewing. Choose which version to keep.</Copy>
        {[item,item.conflict].map((version,i)=><View key={i} style={{gap:8}}>
          <Copy kind="label">{i?"Server":"Device"} · {version.document?.title??"Deleted"}</Copy>
          {!!version.document && <Copy>{version.document.notes} · {version.document.checks.join(", ")}</Copy>}
          <Button disabled={busy} secondary label={i?"Use server version":"Queue device version"}
            onPress={()=>save(resolve(item,i?"server":"device",randomUUID()))}/>
        </View>)}
      </> : <>
        <Button secondary disabled={busy} label={"Edit "+item.document?.title}
          onPress={()=>{select(item);update(item.document!);report("Viewing loaded into the editor above.");}} />
        <Button secondary disabled={busy} label={confirm===item.id?"Confirm deletion":"Delete viewing"}
          onPress={()=>confirm===item.id?save(edit(item,item.id,null,randomUUID())):remove(item.id)}/>
      </>}
    </Card>)}
    <Card>
      <Copy kind="headline">Map</Copy>
      <Copy kind="note">The selected place or approximate location will open in an external map service.</Copy>
      <Field label="Area or postcode" value={address} maxLength={100} onChangeText={place}/>
      <Button label="Open area in maps" secondary disabled={busy||!address.trim()} onPress={()=>action(()=>map(address))}/>
      <Button label="Use approximate location" secondary disabled={busy} onPress={()=>action(()=>map())}/>
    </Card>
  </>;
}
