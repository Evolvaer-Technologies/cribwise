// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { StudioSummary } from "@/app/pulse-studio/dashboard";
import { createDraft, simulator } from "@/app/pulse-studio/service";
import { photo } from "@/app/pulse-studio/media";

vi.mock("@/app/account-session",()=>({useAccount:()=>({profile:{userId:"preview"}})}));
afterEach(()=>{
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
});

test.each(["agent","landlord"] as const)("only active updates outline the %s portfolio",role=>{
  vi.useFakeTimers();
  const service=simulator("preview",role,sessionStorage);
  render(<StudioSummary role={role}/>);
  const create=screen.getByRole("link",{name:"Create Pulse"});
  expect(create.getAttribute("href")).toBe("/pulse-studio#create");
  expect(create.querySelector("path[stroke-dasharray]")).toBeTruthy();
  const home=screen.getByRole("link",{name:/Oak House.*142/});
  const publish=(caption:string)=>{
    const draft={...createDraft("oak"),cover:"sample",caption,detail:"Kitchen",
      media:[{...photo("sample"),alt:"Kitchen"}]};
    service.publish({draft,rights:true,reviewed:true,change:{kind:"temporary"}},"success");
    act(()=>vi.advanceTimersByTime(5000));
    return draft.id;
  };
  expect(home.querySelector("b")).toBeNull();
  const first=publish("Kitchen tour");
  expect(home.querySelector("b")?.textContent).toBe("1");
  publish("Updated photos");
  expect(home.querySelectorAll("svg > path[stroke-dasharray]")).toHaveLength(2);
  service.manage(first,"withdraw");
  act(()=>vi.advanceTimersByTime(5000));
  expect(home.querySelector("b")?.textContent).toBe("1");
  vi.setSystemTime(Date.now()+8*86400000);
  act(()=>vi.advanceTimersByTime(5000));
  expect(home.querySelector("b")).toBeNull();
  expect(home.getAttribute("href")).toBe("/pulse-studio#example-oak");
});
