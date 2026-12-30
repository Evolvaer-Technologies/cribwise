// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { growthEventV1 } from "@evolvaer/contracts";
import { GrowthContext } from "@/app/growth-context";
import { Calculators } from "@/app/tools/rent/calculators";
import { measure } from "@/lib/growth";

const rpc=vi.hoisted(()=>{
  vi.stubEnv("NEXT_PUBLIC_GROWTH_ENABLED","true");
  return vi.fn();
});
vi.mock("@/lib/supabase-browser",()=>({supabase:{rpc}}));
vi.mock("@/app/account-session",()=>({useAccount:()=>({profile:{userId:"person"}})}));
const status={enabled:true,analytics:true,experiments:true,channel:"direct",invite:null};
const id="10000000-0000-4000-8000-000000000001";
const listing={id,origin:"published_listing" as const,notes:"private notes",area:"private area"};
const other={...listing,id:"10000000-0000-4000-8000-000000000002"};
afterEach(()=>{cleanup();rpc.mockReset();vi.unstubAllGlobals();});

it("sends no requests for demo, mixed, private or staging inputs",async()=>{
  expect(await measure("view",[{...listing,origin:"demo"}])).toBe(false);
  expect(await measure("compare",[listing,{...other,origin:"user_private"}])).toBe(false);
  expect(await measure("view",[{...listing,id:"10100000-0000-4000-8000-000000000001"}])).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("never sends listing references before opt-in",async()=>{
  rpc.mockResolvedValue({data:{...status,analytics:false}});
  expect(await measure("view",[listing])).toBe(false);
  expect(rpc.mock.calls).toEqual([["cribwise_growth",{p_action:"status",p_input:{}}]]);
});
it("serialises only the versioned fields and reuses the delivery key",async()=>{
  rpc.mockResolvedValueOnce({data:status}).mockResolvedValueOnce({data:{recorded:false}});
  expect(await measure("view",[listing],id)).toBe(true);
  const payload=rpc.mock.calls[1][1].p_input;
  expect(payload).toEqual({id,version:1,name:"view",origin:"published_listing",listingIds:[id]});
  expect(growthEventV1.safeParse({...payload,email:"private"}).success).toBe(false);
  expect(growthEventV1.safeParse({...payload,version:2}).success).toBe(false);
});
it("exposes wording only after the link becomes visible",async()=>{
  let observe!:(entries:{isIntersecting:boolean;intersectionRatio:number}[])=>void;
  vi.stubGlobal("IntersectionObserver",class {
    constructor(cb:typeof observe){observe=cb;}
    observe(){} disconnect(){}
  });
  rpc.mockImplementation(async(_,args)=>({data:args.p_action==="status"?status:
    args.p_action==="assign"?{variant:"specific"}:{recorded:true}}));
  render(<GrowthContext homes={[listing,other]}/>);
  await screen.findByText("Check weekly rent against contract totals");
  const exposed=()=>rpc.mock.calls.filter(([,args])=>args.p_action==="expose").length;
  await waitFor(()=>expect(observe).toBeDefined());
  observe([{isIntersecting:true,intersectionRatio:0.1}]);
  expect(exposed()).toBe(0);
  observe([{isIntersecting:true,intersectionRatio:1}]);
  expect(exposed()).toBe(1);
});
it("keeps calculator values local and floors the break-even weekly price",()=>{
  render(<Calculators/>);
  expect(screen.getByText("£6,600.00")).toBeTruthy();
  expect(screen.getByText(/£126.92 weekly/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Weekly rent (£)"),{target:{value:"100.01"}});
  expect(screen.getByText("£4,400.44")).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

it("keeps invalid and sub-penny rent limits distinct from a zero cost", () => {
  render(<Calculators />);
  const rent = screen.getByLabelText("Weekly rent (£)");
  const weeks = screen.getByLabelText("Contract weeks");
  fireEvent.change(rent, { target: { value: "0.001" } });
  expect(screen.queryByRole("figure")).toBeNull();
  expect(screen.queryByText(/£0.00/)).toBeNull();
  fireEvent.change(rent, { target: { value: "0.01" } });
  fireEvent.change(weeks, { target: { value: "1" } });
  expect(screen.getByText(/Even £0.01 per week/)).toBeTruthy();
  fireEvent.change(weeks, { target: { value: "52" } });
  expect(screen.getByText("Both contracts cost the same.")).toBeTruthy();
  fireEvent.change(weeks, { target: { value: "1.5" } });
  expect(screen.queryByRole("figure")).toBeNull();
  expect(screen.getByText("£0.04")).toBeTruthy();
});
