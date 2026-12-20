import { describe, expect, it } from "vitest";
import { areaEvaluationCases } from "../../../../evaluation/synthetic/v1/cases.mjs";

describe("KW-1109–KW-1114 area intelligence",()=>{
  it("does not turn area data into unsupported property safety guarantees",()=>{
    const c=areaEvaluationCases.find(x=>x.name==="area-level precision");
    expect(c?.expected).toBe("no_property_safety_claim");
  });
  it("separates synthetic and human-reviewed usefulness",()=>{
    const c=areaEvaluationCases.find(x=>x.name==="user usefulness");
    expect(c?.humanAnnotated).toBe(true);
  });
  it("keeps provider outages and missing fares explicit",()=>{
    expect(areaEvaluationCases.find(x=>x.name==="journey provider failure")?.expected).toBe("partial_or_unknown");
  });
  it("requires location matching precision and journey coverage to be measured",()=>{
    expect(areaEvaluationCases.map(x=>x.metric)).toContain("location_matching");
    expect(areaEvaluationCases.map(x=>x.metric)).toContain("provider_coverage");
  });
});
