import { PulseHomeStatus } from "./PulseHomeStatus";
import { photos } from "./photos";
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { total, rankCosts } from "@evolvaer/client/pricing";
import { examples } from "@evolvaer/client/examples";
import type { Catalogue, Home } from "@evolvaer/client/homes";
import { displayMoney, type PulseCategory, type PassportFact } from "@evolvaer/contracts";
import { brand } from "@evolvaer/design-tokens/native";
import { Button, Card, Copy, Field, Resource, row, usePalette } from "./ui";
import type { Services } from "./api";

export type Listing = Pick<Home,"id"|"name"|"area"|"rent"|"bills"|"weeks"|"deposit"|"propertyId"> & Partial<Home>;
export type RecordLink = { propertyId: string; label: string };
const sample = examples.map((value, i) => ({ ...value, id: "demo-" + i, propertyId: null }));

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });
const cash = (n: number | null) => n === null ? "Unknown" : gbp.format(n);
type Actions = { selected: Listing[]; toggle: (item: Listing) => void; open: (item: RecordLink) => void };
export function Homes({ api, ...actions }: Actions & { api?: Services }) {
  if (!api) return <Results {...actions} />;
  return <Resource load={api.homes} unavailable="Homes are unavailable. Check your connection.">
    {(data, refresh) => <Results {...actions} data={data} refresh={refresh} />}
  </Resource>;
}
function Results({ selected, toggle, open, data, refresh }: Actions & { data?: Catalogue; refresh?: () => void }) {
  const [query, search] = useState("");
  const [limit, more] = useState(12);
  const palette = usePalette();
  const wide = useWindowDimensions().width >= 720;
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const listings: Listing[] = data?.listings ?? sample;
  const filtered = listings.filter(item => matches(item.name + " " + item.area));
  const records = data?.records.filter(record => matches(record.label)) ?? [];
  return <>
    <Field label="Find a home" placeholder="Search by name or area" value={query}
      onChangeText={text => { search(text); more(12); }} maxLength={100} />
    {!data && <Copy kind="note">Example homes · Fictional prices and illustrative photos.</Copy>}
    {data && !data.available && <Copy alert>Live listings are unavailable. Property records may still be accessible.</Copy>}
    {!filtered.length && !records.length && <Copy>No matching homes.</Copy>}
    <View style={{ ...row, alignItems: "flex-start" }}>
      {filtered.slice(0, limit).map(item => {
        const added = selected.some(other => other.id === item.id);
        return <View key={item.id} style={{ width: wide ? "48%" : "100%" }}>
          <Card>
            {!data && <Image accessible={false} source={photos[sample.findIndex(x => x.id === item.id)]}
              resizeMode="cover" style={{ width: "100%", height: 170, borderRadius: 14 }} />}
            <View style={row}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: brand.green }} />
              <Copy kind="note">{item.area}</Copy></View>
            <Copy kind="headline">{item.name}</Copy>
            <Copy kind="headline" color={palette.link}>{cash(item.rent)} / week</Copy>
            <Copy>Bills {cash(item.bills)} / week · {item.weeks} weeks</Copy>
            {item.source && <Copy kind="note">{item.source} · {item.beds} beds · {item.move}</Copy>}
            <Button label={added ? "Remove from Compare" : "Add to Compare"} selected={added}
              icon={added ? "checkmark-circle" : "add"} disabled={!added && selected.length >= 4}
              secondary={added} onPress={() => toggle(item)} />
            {item.propertyId ? <Button secondary label="Property Passport" icon="document-text-outline"
              onPress={() => open({ propertyId: item.propertyId!, label: item.name })} /> :
              <Copy kind="note">No linked Property Passport.</Copy>}
          </Card>
        </View>;
      })}
    </View>
    {selected.length >= 4 && <Copy alert>Remove a home to compare another.</Copy>}
    {!!records.length && <Copy kind="headline">Property records</Copy>}
    {records.slice(0,limit).map(record => <Button key={record.propertyId} secondary label={record.label}
      hint="Open Property Passport" onPress={() => open(record)} />)}
    {Math.max(filtered.length, records.length) > limit && <Button secondary label="Show more" onPress={() => more(limit + 12)} />}
    {refresh && <Button label="Refresh listings" icon="refresh" secondary onPress={refresh} />}
  </>;
}
export function Compare({ selected, toggle, homes }: Pick<Actions,"selected"|"toggle"> & { homes: () => void }) {
  const [basis, change] = useState<"weekly" | "contract" | "deposit">("weekly");
  const ranking = rankCosts(selected, basis);
  return <>
    <Card color={brand.yellow}>
      <Copy kind="headline" color={brand.ink}>{selected.length} of 4 homes</Copy>
      <Copy color={brand.ink}>Compare rent and listed bills over each contract. Deposits and other costs are separate.</Copy>
    </Card>
    {selected.length > 1 && <>
      <View style={row}>
        {(["weekly", "contract", "deposit"] as const).map(name =>
          <Button key={name} label={name[0].toUpperCase() + name.slice(1)} selected={name === basis}
            secondary={name !== basis} onPress={() => change(name)} />)}
      </View>
      <Copy alert>{ranking ? "Lowest known " + basis + " amount · " + cash(ranking.lowest) +
        " · " + ranking.winners.map(item => item.name).join(", ") : "No known amounts to compare."}</Copy>
    </>}
    {selected.map(item => <Card key={item.id}>
      <Copy kind="headline">{item.name}</Copy>
      <Copy>{cash(item.rent)} rent + {cash(item.bills)} bills per week</Copy>
      <Copy kind="headline">{cash(total(item))} for {item.weeks} weeks</Copy>
      <Copy>Deposit · {cash(item.deposit)}</Copy>
      <Button label={"Remove " + item.name} secondary onPress={() => toggle(item)} />
    </Card>)}
    <Copy kind="note">Selections are temporary snapshots. Check current prices with the advertiser.</Copy>
    <Button label="Browse homes" onPress={homes} />
  </>;
}
function value(fact: PassportFact) {
  const v = fact.value;
  if (v === null) return fact.status.replaceAll("_"," ");
  if (typeof v !== "object") return String(v);
  return "unit" in v ? v.amount + " " + v.unit : displayMoney(v,"en-GB");
}
export function Passport({ api, record, ask }: { api: Services; record: RecordLink; ask: () => void }) {
  return <Resource load={signal => api.passport(record.propertyId, signal)}
    unavailable="Property intelligence is unavailable. The record may have changed.">
    {data => <>
      <Card><Copy kind="headline">{record.label}</Copy>
        <Copy>{data.identity.physicalType} · {data.identity.occupancy}</Copy>
        <Copy kind="note">Unverified property record. Confirm details before making a decision.</Copy>
      </Card>
      {data.facts.map(fact => <Card key={fact.id}>
        <Copy kind="label">{fact.attribute.replaceAll("_"," ")}</Copy>
        <Copy>{value(fact)}</Copy>
        <Copy kind="note">{fact.source} · {fact.verification} · freshness {fact.freshness}</Copy>
        <Copy kind="note">{fact.observedAt ? "Observed " + fact.observedAt.slice(0,10) : "Observation date unknown"}</Copy>
      </Card>)}
      {!data.facts.length && <Copy>No supporting facts available.</Copy>}
      {!!data.missing.length && <Copy kind="note">Missing information · {data.missing.join(", ")}</Copy>}
      <Button label="Ask about this home" onPress={ask} />
    </>}
  </Resource>;
}

type PreviewUpdate = Pick<Listing,"id"|"name"|"area"|"rent"> & {
  category:PulseCategory; caption:string;
};

function usePreviewSelection(id?:string) {
  const [ids,setIds]=useState<string[]>([]);
  const selected=!!id&&ids.includes(id);
  return [selected,()=>{if(id)setIds(rows=>rows.includes(id)?rows.filter(key=>key!==id):[...rows,id]);}] as const;
}

export function PulsePreview({ open }: { open: (record: RecordLink) => void }) {
  const [filter,setFilter]=useState<"for-you"|"price"|"availability"|"viewing">("for-you");
  const [selected,setSelected]=useState<PreviewUpdate|null>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  const [paused,setPaused]=useState(true);
  const [saved,toggleSave]=usePreviewSelection(selected?.id);
  const [compared,toggleCompare]=usePreviewSelection(selected?.id);
  const [seen,setSeen]=useState<string[]>([]);
  useEffect(()=>{
    if(selected)setSeen(ids=>ids.includes(selected.id)?ids:[...ids,selected.id]);
  },[selected]);

  const { width }=useWindowDimensions();
  const palette=usePalette();
  const wide=width>=720;
  const compact=width<540;
  const updates=useMemo(()=>([
    {id:"oak",name:"Oak House",area:"Fallowfield",rent:142,category:"Property walkthrough",caption:"A refreshed kitchen and living room are ready for an example viewing."},
    {id:"mill",name:"The Mill",area:"Salford Quays",rent:128,category:"Price reduction",caption:"Example rent reduced by £5 per week."},
    {id:"maple",name:"Maple House",area:"Selly Oak",rent:112,category:"New availability",caption:"An example room is available."},
  ] satisfies PreviewUpdate[]).filter(item=>filter==="for-you"||
    (filter==="price"&&item.category==="Price reduction")||
    (filter==="availability"&&item.category==="New availability")||
    (filter==="viewing"&&item.category==="Property walkthrough")),[filter]);
  function step(direction:number) {
    const index=updates.findIndex(item=>item.id===selected?.id);
    setSelected(updates[(index+direction+updates.length)%updates.length]);
  }
  useEffect(()=>{
    if(!selected||paused)return;
    const timer=setTimeout(()=>{
      const index=updates.findIndex(item=>item.id===selected.id);
      if(updates[index+1])setSelected(updates[index+1]);
      else setPaused(true);
    },6000);
    return ()=>clearTimeout(timer);
  },[selected,paused,updates]);
  return <>
    <Card color={palette.surface}>
      <Copy kind="label" color={palette.link}>PULSE DISCOVERY</Copy>
      <Copy kind="headline">Property updates</Copy>
      <Copy>Example property updates. No live matching or publisher delivery.</Copy>
    </Card>
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{gap:12,paddingVertical:8,paddingHorizontal:2}}>
      {updates.map(item=>{
        const photoIndex=item.id==="oak"?0:item.id==="mill"?1:2;
        return <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={`Open ${item.name} status, £${item.rent} per week, ${item.area}, ${seen.includes(item.id)?"Viewed":"1 unseen"}`}
          onPress={()=>{setPaused(true);setSelected(item);}}
          style={({pressed})=>({width:112,alignItems:"center",gap:5,
            paddingHorizontal:4,paddingVertical:12,borderRadius:16,borderWidth:1,
            borderColor:pressed?palette.link:palette.line,backgroundColor:pressed?palette.tint:palette.surface})}>
          <PulseHomeStatus photo={photos[photoIndex]} viewedStatusCount={seen.includes(item.id)?1:0}/>
          <Copy kind="label" color={palette.copy}>{item.name}</Copy>
          <Copy kind="note" color={palette.link}>£{item.rent}/wk</Copy>
          <Copy kind="note" color={palette.muted}>{item.area}</Copy>
        </Pressable>;
      })}
    </ScrollView>
    <View style={{...row,flexWrap:"wrap"}}>
      {(["for-you","price","availability","viewing"] as const).map(name=>
        <Button key={name} label={name==="for-you"?"For you":name[0].toUpperCase()+name.slice(1)}
          selected={filter===name} secondary={filter!==name} onPress={()=>setFilter(name)} />)}
    </View>
    <View style={{...row,alignItems:"stretch"}}>
      {updates.map(item=>{
        const photoIndex=item.id==="oak"?0:item.id==="mill"?1:2;
        return <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.name} Pulse update`}
          onPress={()=>{setPaused(true);setSelected(item);}}
          style={{width:compact?"100%":"48%",minWidth:wide?280:0}}>
          <Card color={palette.surface}>
            <View style={{height:220,borderRadius:12,overflow:"hidden",backgroundColor:palette.surface,borderWidth:2,borderColor:brand.blue}}>
              <Image source={photos[photoIndex]} resizeMode="cover"
                style={{width:"100%",height:"100%"}} accessible={false}/>
              <View style={{position:"absolute",left:8,top:8,backgroundColor:"#0B1120D9",borderRadius:18,paddingHorizontal:9,paddingVertical:6}}>
                <Copy kind="note" color="#F8FAFC">{item.category}</Copy>
              </View>
              <View style={{position:"absolute",right:8,bottom:8,backgroundColor:brand.yellow,borderRadius:18,paddingHorizontal:8,paddingVertical:5}}>
                <Copy kind="note" color={brand.ink}>{seen.includes(item.id)?"Viewed":"Unseen"}</Copy>
              </View>
            </View>
            <Copy kind="headline">{item.name}</Copy>
            <Copy kind="headline" color={palette.link}>£{item.rent}/week</Copy>
            <Copy kind="note">{item.area} · Synthetic update</Copy>
          </Card>
        </Pressable>;
      })}
    </View>
    {!updates.length&&<Copy>No matching preview updates.</Copy>}
    <Modal visible={!!selected} animationType="fade" transparent={false}
      onRequestClose={()=>setSelected(null)} presentationStyle="fullScreen">
      {selected&&<View accessibilityViewIsModal style={{flex:1,backgroundColor:palette.canvas,paddingTop:12,paddingHorizontal:12}}>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",minHeight:52}}>
          <View style={{flexDirection:"row",gap:6}}>
            {updates.map((item,index)=><View key={item.id} style={{height:3,width:32,borderRadius:3,backgroundColor:item.id===selected.id?brand.blue:"#94A3B866"}}/>)}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close Pulse viewer"
            onPress={()=>setSelected(null)}
            style={{minHeight:48,minWidth:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:palette.surface,borderWidth:1,borderColor:palette.line}}>
            <Copy color={palette.copy}>Close</Copy>
          </Pressable>
        </View>
        <View style={{flex:1}}>
          <View
            onTouchStart={event=>{
              const point=event.nativeEvent.touches[0];
              touch.current=point?{x:point.pageX,y:point.pageY}:null;
            }}
            onTouchEnd={event=>{
              const start=touch.current;
              touch.current=null;
              const point=event.nativeEvent.changedTouches[0];
              if(!start||!point) return;
              const dx=point.pageX-start.x;
              const dy=point.pageY-start.y;
              if(dy>70&&Math.abs(dy)>Math.abs(dx)){setSelected(null);return;}
              if(Math.abs(dx)>70&&Math.abs(dx)>2*Math.abs(dy)){
                step(dx<0?1:-1);
              }
            }}
            style={{flex:1,borderRadius:16,overflow:"hidden",backgroundColor:brand.ink,borderWidth:1,borderColor:palette.line}}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={paused?"Play Pulse updates":"Pause Pulse playback"}
              onPress={()=>setPaused(value=>!value)}
              onLongPress={()=>setPaused(true)}
              style={{width:"100%",height:"100%"}}>
              <Image source={photos[selected.id==="oak"?0:selected.id==="mill"?1:2]}
                resizeMode="cover" style={{width:"100%",height:"100%"}} accessible={false}/>
            </Pressable>
          </View>
          <ScrollView key={selected.id} style={{maxHeight:"54%",borderRadius:16,backgroundColor:palette.surface}}
            contentContainerStyle={{gap:8,padding:12,paddingBottom:32}}>
            <Copy kind="label" color={palette.link}>{selected.category} · Synthetic</Copy>
            <Copy kind="title" color={palette.copy}>{selected.name}</Copy>
            <Copy kind="headline" color={palette.link}>£{selected.rent}/week</Copy>
            <Copy color={palette.copy} kind="note">{selected.area}</Copy>
            <Button label={saved?"Saved property":"Save property"} selected={saved} secondary={!saved} onPress={toggleSave} />
            <Button label={compared?"Added to compare":"Compare property"} selected={compared} secondary={!compared} onPress={toggleCompare} />
            <Button label="View property" secondary
              onPress={()=>{setSelected(null);open({propertyId:selected.id,label:selected.name});}} />
            <Copy color={palette.copy}>{selected.caption}</Copy>
            <Copy kind="note" color={palette.muted}>Temporary update · Publisher verification is illustrative</Copy>
            <Button label={paused?"Play updates":"Pause playback"} secondary={false}
              onPress={()=>setPaused(value=>!value)} />
            <View style={{...row,justifyContent:"space-between"}}>
              <Button label="Previous" secondary onPress={()=>step(-1)} />
              <Button label="Next" secondary onPress={()=>{const index=updates.findIndex(item=>item.id===selected.id);setSelected(updates[(index+1)%updates.length]);setPaused(false);}} />
            </View>
          </ScrollView>
        </View>
      </View>}
    </Modal>
  </>;
}
