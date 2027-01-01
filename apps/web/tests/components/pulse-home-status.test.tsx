// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { homeOutline, homePath } from "@evolvaer/design-tokens/pulse-home";
import { PulseHomeStatus } from "@/app/pulse-home-status";

afterEach(cleanup);

test("each photo clips to its own outline; the create variant has no image",()=>{
  const {container}=render(<>
    <PulseHomeStatus imageUrl="/houses/0.png"/>
    <PulseHomeStatus imageUrl="/houses/1.png" size="compact" activeStatusCount={2}/>
    <PulseHomeStatus variant="create" size="large"/>
  </>);
  const photos=container.querySelectorAll("img");
  expect(photos).toHaveLength(2);
  expect(photos[0].style.clipPath).not.toEqual(photos[1].style.clipPath);
  photos.forEach(photo=>{
    const mask=photo.parentElement!.querySelector("clipPath")!;
    expect(photo.style.clipPath).toContain(mask.id);
    expect(mask.firstElementChild!.getAttribute("d")).toBe(homePath);
    expect(photo.parentElement!.querySelector("svg > path")!.getAttribute("d")).toBe(homePath);
    expect(photo.getAttribute("loading")).toBe("lazy");
  });
  expect(container.querySelector('[data-size="large"] path[stroke-dasharray]')).toBeTruthy();
});

test("appending and removing updates preserves individual viewed flags",()=>{
  const {container,rerender}=render(<PulseHomeStatus statusSegments={[false]}/>);
  const segments=()=>container.querySelectorAll("svg > path[stroke-dasharray]");
  expect(segments()).toHaveLength(0);
  rerender(<PulseHomeStatus statusSegments={[false,true,false]}/>);
  expect([...segments()].map(p=>p.getAttribute("stroke"))).toEqual(["var(--kw-action)","var(--pulse-viewed)","var(--kw-action)"]);
  expect(container.querySelector("b")?.textContent).toBe("2");
  rerender(<PulseHomeStatus statusSegments={[true,false]}/>);
  expect(segments()).toHaveLength(2);
  rerender(<PulseHomeStatus statusSegments={[true]}/>);
  expect(container.querySelector("b")).toBeNull();
  expect(container.querySelector("svg > path")?.getAttribute("stroke")).toBe("var(--pulse-viewed)");
});

test("dense outlines stay bounded without dropping the last unseen or viewed state",()=>{
  for(const viewedStatusCount of [1,999]){
    const {segments,unseen}=homeOutline({activeStatusCount:1000,viewedStatusCount});
    expect(segments).toHaveLength(8);
    expect(new Set(segments.map(s=>s.viewed)).size).toBe(2);
    expect(unseen).toBe(1000-viewedStatusCount);
  }
});
