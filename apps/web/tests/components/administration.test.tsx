// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Console } from "@/app/(administration)/admin/console";
import Administration from "@/app/(administration)/admin/page";

const {rpc,verify}=vi.hoisted(()=>({rpc:vi.fn(),verify:vi.fn()}));
vi.mock("@/lib/supabase-browser",()=>({supabase:{rpc,auth:{mfa:{
  listFactors:async()=>({data:{totp:[{id:"test-factor",status:"verified"}]}}),
  challengeAndVerify:verify,
}}}}));
vi.mock("@/app/account-session",()=>({useAccount:()=>({profile:{userId:"test"}})}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("404");}}));

afterEach(()=>{cleanup(); rpc.mockReset(); verify.mockReset(); vi.unstubAllEnvs();});
function unlock() {
  render(<Console/>);
  fireEvent.change(screen.getByLabelText("Authenticator code"),{target:{value:"123456"}});
  fireEvent.click(screen.getByText("Verify access"));
}
it("keeps the route closed unless the server explicitly enables it",()=>{
  vi.stubEnv("KRIBWISE_ADMIN_ENABLED",undefined);
  expect(Administration).toThrow("404");
});
it("never requests records after failed verification",async()=>{
  verify.mockResolvedValue({error:{message:"internal"}});
  unlock();
  await screen.findByText(/Access unavailable/);
  expect(rpc).not.toHaveBeenCalled();
  expect(screen.queryByText("internal")).toBeNull();
});
it("labels development data, hides unrelated permissions and locks on revocation",async()=>{
  verify.mockResolvedValue({error:null});
  rpc.mockResolvedValueOnce({data:{environment:"fixture",data:["dashboard"]}})
    .mockResolvedValueOnce({data:{environment:"fixture",data:{accounts:123}}})
    .mockResolvedValueOnce({error:{code:"42501"}});
  unlock();
  await screen.findByText("123");
  expect(screen.getByText("Development fixtures")).toBeTruthy();
  expect(screen.queryByText("Support")).toBeNull();
  fireEvent.click(screen.getByText("Refresh"));
  await screen.findByText("Verify access");
  expect(screen.queryByText("123")).toBeNull();
});
it("separates case support from account administration",async()=>{
  verify.mockResolvedValue({error:null});
  rpc.mockResolvedValueOnce({data:{environment:"live",data:["support"]}})
    .mockResolvedValueOnce({data:{case:"unavailable"}});
  unlock();
  await screen.findByText("Live platform data");
  fireEvent.change(screen.getByLabelText("Account ID"),{target:{value:"synthetic"}});
  fireEvent.change(screen.getByLabelText("Ticket reference"),{target:{value:"CASE-123"}});
  fireEvent.click(screen.getByText("Continue"));
  await screen.findByText("unavailable");
  expect(rpc).toHaveBeenLastCalledWith("cribwise_admin_support",{p_action:"inspect",p_account:"synthetic",p_ticket:"CASE-123"});
  expect(screen.queryByText("Audit")).toBeNull();
});
