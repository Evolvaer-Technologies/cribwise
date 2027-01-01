import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { Resource } from "../ui";
import { Compare, Passport, PulsePreview } from "../housing";
import { Assistant, Feed } from "../social";
import type { Services } from "../api";

vi.mock("react-native", () => ({
  ActivityIndicator:"ActivityIndicator", Pressable:"Pressable", Text:"Text", TextInput:"TextInput",
  View:"View", Switch:"Switch", Image:"Image", Modal:"Modal", ScrollView:"ScrollView", useWindowDimensions:()=>({width:320,fontScale:2}),
}));
vi.mock("@expo/vector-icons/Ionicons",()=>({default:"Icon"}));
vi.mock("react-native-svg",()=>({default:"Svg", Path:"Path", Image:"Photo", ClipPath:"ClipPath", Defs:"Defs", Circle:"Circle"}));
vi.mock("../photos",()=>({photos:[1,2,3]}));
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
let tree: ReactTestRenderer;
afterEach(async()=>{ if(tree) await act(async()=>tree.unmount()); });
const output=()=>JSON.stringify(tree.toJSON());
const press=(name:string)=>tree.root.find(node=>node.props.accessibilityLabel===name && node.props.accessibilityRole==="button");
it("announces loading, exposes a retry action with a native touch target and recovers",async()=>{
  let fail!: (error:Error)=>void;
  const load=vi.fn().mockImplementationOnce(()=>new Promise((_,reject)=>{fail=reject;})).mockResolvedValue("restored");
  await act(async()=>{tree=create(<Resource load={load} unavailable="Unavailable">{data=>String(data)}</Resource>);});
  expect(output()).toContain("Loading");
  expect(output()).toContain("polite");
  await act(async()=>fail(Error("private details")));
  expect(output()).toContain("Unavailable");
  expect(output()).not.toContain("private details");
  const retry=press("Try again");
  expect(retry.props.style({pressed:false}).minHeight).toBeGreaterThanOrEqual(48);
  await act(async()=>retry.props.onPress());
  expect(output()).toContain("restored");
});
it("ignores late data after an account switch and cancels the prior read",async()=>{
  let finish!: (value:string)=>void;
  let signal!:AbortSignal;
  const first=(s:AbortSignal)=>new Promise<string>(resolve=>{signal=s;finish=resolve;});
  await act(async()=>{tree=create(<Resource key="one" load={first} unavailable="Offline">{value=>value}</Resource>);});
  await act(async()=>{tree.update(<Resource key="two" load={async()=>"second"} unavailable="Offline">{value=>value}</Resource>);});
  await act(async()=>finish("first account private data"));
  expect(signal.aborted).toBe(true);
  expect(output()).toContain("second");
  expect(output()).not.toContain("first account");
});
it("never fabricates intelligence or group content on access failure",async()=>{
  const unavailable=async()=>{throw Error("sensitive");};
  const api={passport:unavailable,community:{list:unavailable}} as unknown as Services;
  await act(async()=>{tree=create(<Passport api={api} record={{propertyId:"1",label:"Private"}} ask={()=>{}}/>);});
  expect(output()).toContain("Property intelligence is unavailable");
  await act(async()=>tree.update(<Feed api={api} group={{id:"2",name:"Example"}}/>));
  expect(output()).toContain("Feed unavailable");
  expect(output()).not.toContain("sensitive");
});
it("uses accessible selection states and preserves unknown deposits",async()=>{
  const item={id:"1",name:"House",area:"Example",weeks:44,deposit:null,bills:3,rent:90,propertyId:null};
  await act(async()=>{tree=create(<Compare selected={[item,{...item,id:"2"}]} toggle={()=>{}} homes={()=>{}}/>);});
  expect(press("Weekly").props.accessibilityState.selected).toBe(true);
  await act(async()=>press("Deposit").props.onPress());
  expect(press("Deposit").props.accessibilityState.selected).toBe(true);
  expect(output()).toContain("No known amounts");
});
it("labels question and AI consent controls and defaults to private guidance",async()=>{
  await act(async()=>{tree=create(<Assistant api={{} as Services}/>);});
  expect(output()).toContain("Housing question");
  expect(tree.root.findByProps({accessibilityLabel:"Allow AI assistance"}).props.value).toBe(false);
  expect(press("Ask assistant").props.accessibilityState.disabled).toBe(true);
});

it("opens the Pulse preview viewer with property actions",async()=>{
  await act(async()=>{tree=create(<PulsePreview open={()=>{}}/>);});
  expect(output()).toContain("Property updates");
  expect(output()).toContain("xMidYMid slice");
  expect(output()).toContain("1 unseen");
  await act(async()=>press("Open Oak House Pulse update").props.onPress());
  expect(output()).toContain("Close Pulse viewer");
  expect(output()).toContain("Oak House");
  await act(async()=>press("Save property").props.onPress());
  await act(async()=>press("Compare property").props.onPress());
  await act(async()=>press("Next").props.onPress());
  expect(output()).not.toContain("Saved property");
  expect(output()).not.toContain("Added to compare");
  await act(async()=>press("Previous").props.onPress());
  expect(output()).toContain("Added to compare");
  expect(output()).toContain("Saved property");
});

it("slides separate Pulse cards without a visible scrollbar",async()=>{
  await act(async()=>{tree=create(<PulsePreview open={()=>{}}/>);});
  const status=press("Open Oak House status, £142 per week, Fallowfield, 1 unseen");
  expect(status.parent?.props.horizontal).toBe(true);
  expect(status.props.style({pressed:false}).borderWidth).toBe(1);
  expect(status.parent?.props.showsHorizontalScrollIndicator).toBe(false);
});
