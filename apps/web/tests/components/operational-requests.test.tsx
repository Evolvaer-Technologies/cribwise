// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Decisions } from "@/app/community/decisions";
import { Requests } from "@/app/privacy/requests";

const rpc=vi.hoisted(()=>vi.fn());
const session = vi.hoisted(() => ({ userId: "example" }));
vi.mock("@/lib/supabase-browser",()=>({supabase:{rpc}}));
vi.mock("@/app/account-session",()=>({useAccount:()=>({profile:session})}));
afterEach(()=>{cleanup();rpc.mockReset();session.userId="example";});
it("pins an appeal to the reported contribution and shows submission status",async()=>{
  const id="11111111-1111-4111-8111-111111111111";
  const item={id,category:"spam",resolution:"Repetitive",resolved_at:"2026-01-01",can_appeal:true};
  rpc.mockResolvedValueOnce({data:[item]}).mockResolvedValueOnce({data:id})
    .mockResolvedValueOnce({data:[{...item,appeal:"pending",can_appeal:false}]});
  render(<Decisions/>);
  fireEvent.click(await screen.findByText(/Moderation notices/));
  fireEvent.change(screen.getByLabelText(/reconsidered/),{target:{value:"Incorrect classification"}});
  fireEvent.click(screen.getByText("Request independent review"));
  await screen.findByText(/Appeal pending/);
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write",{p_action:expect.objectContaining({
    op:"appeal",reportId:id,expectedUser:"example",
  })});
});
it("submits a deletion review without invoking account deletion",async()=>{
  rpc.mockResolvedValueOnce({data:[]}).mockResolvedValueOnce({data:[{kind:"deletion",id:"abc",state:"requested"}]});
  render(<Requests/>);
  fireEvent.click(screen.getByText("Manage privacy requests"));
  await screen.findByText("No requests.");
  fireEvent.change(screen.getByLabelText("Request type"),{target:{value:"deletion"}});
  fireEvent.click(screen.getByText("Submit request"));
  await screen.findByText("Cancel request");
  expect(rpc).toHaveBeenLastCalledWith("cribwise_privacy_requests",{p_kind:"deletion",p_cancel:null});
});

it("locks an unconfirmed appeal and drops private notices on account change", async () => {
  const item = { id:"11111111-1111-4111-8111-111111111111", category:"spam",
    resolution:"Repeated messages", resolved_at:"2026-01-01", can_appeal:true };
  rpc.mockResolvedValueOnce({data:[item]}).mockResolvedValueOnce({error:{message:"internal detail"}})
    .mockResolvedValueOnce({data:[]});
  const view = render(<Decisions />);
  fireEvent.click(await screen.findByText(/Moderation notices/));
  const field = screen.getByLabelText(/reconsidered/);
  const form = field.closest("form")!;
  fireEvent.change(field, {target:{value:"   "}});
  fireEvent.submit(form);
  expect(rpc).toHaveBeenCalledTimes(1);
  fireEvent.change(field, {target:{value:"Different locations"}});
  fireEvent.submit(form);
  fireEvent.submit(form);
  await screen.findByText(/Appeal unconfirmed/);
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/internal detail/)).toBeNull();
  session.userId = "other";
  view.rerender(<Decisions />);
  expect(screen.queryByText(/Repeated messages/)).toBeNull();
});
