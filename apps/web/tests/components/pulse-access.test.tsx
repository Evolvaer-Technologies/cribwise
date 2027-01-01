// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PulseDiscoveryFeed } from "@/app/pulse-discovery";
import { blankIntent, housingIntentKey } from "@/app/intentions/model";

const state = vi.hoisted(() => ({
  userId: "first" as string | null, role: "renter", enabled: true,
  marks: { house: [], tray: [] }
}));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: state }) }));
vi.mock("@/app/account/role", () => ({ useExperience: () => state.role }));
vi.mock("@/app/intentions/entry", () => ({ get preview() { return state.enabled; } }));
vi.mock("@/app/flat-demo", () => ({ useFlatDemo: () => state }));
vi.mock("@/app/property-saved-state", () => ({ usePropertySavedState: () => ({ isSaved: () => false, isCompared: () => false }) }));
vi.mock("@/app/pulse-flags", () => ({ pulseDiscoveryEnabled: true }));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  Object.assign(state, {userId:"first", role:"renter", enabled:true});
});

function seed(account:string, name:string, id:string) {
  sessionStorage.setItem(housingIntentKey(account), JSON.stringify([
    {...blankIntent(), id, name, state:"active"}
  ]));
}

test("switching renters clears the previous private selection", async () => {
  const first="00000000-0000-4000-8000-000000000701";
  seed("first","First search",first);
  seed("second","Second search","00000000-0000-4000-8000-000000000702");
  const {rerender,container}=render(<PulseDiscoveryFeed/>);
  await screen.findByText(/First search/,{selector:"option"});
  expect(container.querySelector('a[href="/intentions"]')).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Housing intention/),{target:{value:first}});
  state.userId="second";
  rerender(<PulseDiscoveryFeed/>);
  expect(screen.queryByText(/First search/)).toBeNull();
  await screen.findByText(/Second search/,{selector:"option"});
  expect(screen.getByDisplayValue("All active searches")).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Housing intention/),{target:{value:"all"}});
  await screen.findByDisplayValue("Public discovery");
});

test.each([
  ["renter",null,true], ["renter","first",false], ["landlord","first",true], ["agent","first",true]
])("public discovery without private controls for %s %s enabled=%s",async(role,userId,enabled)=>{
  Object.assign(state,{role,userId,enabled});
  seed("first","Private search","00000000-0000-4000-8000-000000000701");
  const {container}=render(<PulseDiscoveryFeed/>);
  await screen.findByText("Property updates");
  expect(container.querySelector('a[href="/intentions"]')).toBeNull();
  expect(screen.queryByText(/Private search/)).toBeNull();
});

vi.mock("next/link", () => ({
  default: ({href,children,onNavigate}: {href:string; children:React.ReactNode; onNavigate?:()=>void}) =>
    <a href={href} onClick={event=>{event.preventDefault(); onNavigate?.();}}>{children}</a>
}));

test.each(["", "all", "00000000-0000-4000-8000-000000000701"])(
  "returning from details restores search mode %j", async value => {
    seed("first","My search","00000000-0000-4000-8000-000000000701");
    const feed=render(<PulseDiscoveryFeed/>);
    const select=await screen.findByLabelText(/Housing intention/);
    fireEvent.change(select,{target:{value}});
    fireEvent.click(feed.container.querySelector('article a[href="/houses/demo-oak"]')!);
    feed.unmount();
    render(<PulseDiscoveryFeed/>);
    expect((await screen.findByLabelText(/Housing intention/) as HTMLSelectElement).value).toBe(value);
  }
);
