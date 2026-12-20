import { describe, expect, it } from "vitest";
import { evidenceFusionCases } from "../../../../evaluation/synthetic/v1/cases.mjs";

describe("KW-904–KW-906 evidence fusion fixtures",()=>{
  it("keeps missing units under review rather than malformed",()=>{
    const c=evidenceFusionCases.find(x=>x.name==="missing unit remains reviewable");
    expect(c?.expected).toBe("review");
  });
  it("blocks postcode-only property resolution",()=>{
    const c=evidenceFusionCases.find(x=>x.name==="postcode alone does not resolve identity");
    expect(c?.expected).toBe("unresolved");
  });
  it("preserves period differences as separate observations",()=>{
    const c=evidenceFusionCases.find(x=>x.name==="different periods are preserved");
    expect(c?.expected).toBe("different_period");
  });
  it("does not promote duplicate text to independent corroboration",()=>{
    const c=evidenceFusionCases.find(x=>x.name==="duplicate text is not independent corroboration");
    expect(c?.expected).toBe("duplicate");
  });
});
