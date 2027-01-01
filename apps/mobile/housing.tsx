import { photos } from "./photos";
import { useState } from "react";
import { Image, View, useWindowDimensions } from "react-native";
import { total, rankCosts } from "@evolvaer/client/pricing";
import { examples } from "@evolvaer/client/examples";
import type { Catalogue, Home } from "@evolvaer/client/homes";
import { displayMoney, type PassportFact } from "@evolvaer/contracts";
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

export function PulsePreview({ open }: { open: (record: RecordLink) => void }) {
  const [filter,setFilter]=useState<"for-you"|"price"|"availability"|"viewing">("for-you");
  const updates=[
    {id:"oak",name:"Oak House",area:"Fallowfield",rent:142,category:"Property walkthrough",caption:"A refreshed kitchen and living room are ready for an example viewing."},
    {id:"mill",name:"The Mill",area:"Salford Quays",rent:128,category:"Price reduction",caption:"Example rent reduced by £5 per week."},
    {id:"maple",name:"Maple House",area:"Selly Oak",rent:112,category:"New availability",caption:"An example room is available."},
  ].filter(item=>filter==="for-you"||
    (filter==="price"&&item.category==="Price reduction")||
    (filter==="availability"&&item.category==="New availability")||
    (filter==="viewing"&&item.category==="Property walkthrough"));
  return <>
    <Card color={brand.blue}>
      <Copy kind="headline" color="#fff">Pulse discovery · Preview</Copy>
      <Copy color="#fff">Synthetic property updates. No live matching or publisher delivery.</Copy>
    </Card>
    <View style={{...row,flexWrap:"wrap"}}>
      {(["for-you","price","availability","viewing"] as const).map(name=>
        <Button key={name} label={name==="for-you"?"For you":name[0].toUpperCase()+name.slice(1)}
          selected={filter===name} secondary={filter!==name} onPress={()=>setFilter(name)} />)}
    </View>
    {updates.map(item=><Card key={item.id}>
      <Copy kind="label">{item.category} · Synthetic</Copy>
      <Copy kind="headline">{item.name}</Copy>
      <Copy>{item.area} · £{item.rent}/week</Copy>
      <Copy>{item.caption}</Copy>
      <Button secondary label="Open property"
        onPress={()=>open({propertyId:item.id==="oak"?"oak":item.id==="mill"?"mill":"maple",label:item.name})} />
    </Card>)}
    {!updates.length&&<Copy>No matching preview updates.</Copy>}
  </>;
}
