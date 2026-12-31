// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { housingIntent, intentFilters, intentMinor } from "@evolvaer/contracts";
import { blankIntent, conflicts, duplicate, previewService, proposalConflicts, propose } from "@/app/intentions/model";

beforeEach(() => sessionStorage.clear());
const store = (id = "a") => previewService(id, [], sessionStorage);

test("recover drafts, edit, duplicate and keep state scoped to the owner", async () => {
  const first = blankIntent();
  first.step = 2;
  first.location.primary = "Leeds";
  first.location.alternatives = ["York"];
  first.location.arrivalBy = "08:30";
  await store().save(first);
  expect(await store().list()).toEqual([first]);
  expect(await store("b").list()).toEqual([]);
  const edited = { ...first, name:"New place" };
  await store().save(edited);
  const copy = duplicate(edited);
  expect(copy.id).not.toBe(first.id);
  expect(await store().save(copy)).toEqual([copy,edited]);
});

test("invalid transitions are rejected and complete lifecycle persists", async () => {
  const row = blankIntent();
  await expect(store().save({...row,state:"active"})).rejects.toThrow();
  row.name = "Rent";
  row.location.primary = "Salford";
  for (const state of ["draft","active","paused","active","fulfilled","archived"] as const) {
    expect((await store().save({...row,state}))[0].state).toBe(state);
  }
  await expect(store().save({...row,state:"active"})).rejects.toThrow();
});

test("minor units and empty amounts remain distinct and rent uses the UK period conversion", () => {
  expect(intentMinor("")).toBeNull();
  expect(intentMinor("0")).toBe(0);
  expect(intentMinor("12.34")).toBe(1234);
  for (const amount of ["-1","1.005","NaN","1e4"]) expect(() => intentMinor(amount)).toThrow();
  const row = blankIntent();
  expect(intentFilters(row).maxWeeklyRentMinor).toBeNull();
  row.budget.rentMinor = intentMinor("1300");
  expect(intentFilters(row).maxWeeklyRentMinor).toBe(30000);
});

test("priority and unknown attributes survive validation", () => {
  const row = blankIntent();
  row.requirements = {garden:{value:"Yes",priority:"Required"},parking:{value:"No",priority:"Preferred"}};
  expect(housingIntent.parse(row).requirements).toEqual(row.requirements);
  expect(row.requirements.pets_allowed).toBeUndefined();
  row.location.commuteMinutes = -1;
  expect(housingIntent.safeParse(row).success).toBe(false);
});

test("group proposals are owner-only and conflicting requirements are detected", async () => {
  const group = {name:"Shared",id:"g",owner:true,shared:[]};
  const row = {...blankIntent(),groupId:group.id};
  await previewService("a",[group],sessionStorage).save(row);
  const member = previewService("a",[{...group,owner:false}],sessionStorage);
  expect(await member.list()).toEqual([]);
  await expect(member.save(row)).rejects.toThrow();
  expect(conflicts([{id:"1",field:"bedrooms",operator:"at_least",value:3},
    {id:"2",field:"bedrooms",operator:"at_most",value:2}])).toEqual(["bedrooms"]);
});

test("Kriby asks for missing details and cannot commit a proposal", async () => {
  expect(propose("2 bedrooms in York").clarification).toMatch(/rent/);
  expect(propose("2 bedrooms in York under £300 per week")).toMatchObject({ area:"York",beds:"2",rent:130000 });
  expect(await store().list()).toEqual([]);
});

test("failed writes leave previous records intact", async () => {
  const row = blankIntent();
  await store().save(row);
  const failing = previewService("a",[],{
    getItem: key => sessionStorage.getItem(key),
    setItem: () => { throw Error("quota"); },
  });
  await expect(failing.save(duplicate(row))).rejects.toThrow("quota");
  expect(await store().list()).toEqual([row]);
});

test("private preferences are excluded and a required proposal can conflict with shared needs", () => {
  const row = blankIntent();
  const shared = [{id:"pets", field:"pets_allowed", operator:"equals", value:true}] as const;
  row.requirements.pets_allowed = {value:"No",priority:"Preferred"};
  expect(proposalConflicts([...shared],row)).toEqual([]);
  row.requirements.pets_allowed.priority = "Required";
  expect(proposalConflicts([...shared],row)).toEqual(["pets_allowed"]);
});
