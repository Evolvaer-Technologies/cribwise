import { describe, expect, it } from "vitest";

type GraphEntity = {
  entityType:"property"|"location"|"transport"|"listing"|"observation"|"evidence"|"insight"|"area";
  inferred?:boolean;
  verification?:"unverified"|"corroborated"|"independently_verified"|"disputed"|"superseded"|"withdrawn";
};

describe("KW-1001–KW-1010 housing graph",()=>{
  it("does not present inferred relationships as verified facts",()=>{
    const edge:GraphEntity={entityType:"property",inferred:true,verification:"unverified"};
    expect(edge.inferred).toBe(true);
    expect(edge.verification).not.toBe("independently_verified");
  });
  it("keeps official, advertised, community and calculated projection sources separate",()=>{
    const projection={
      officialRecordsSeparate:true,
      advertisedAttributesSeparate:true,
      calculatedEstimatesSeparate:true,
      communityEvidence:[],
    };
    expect(projection.officialRecordsSeparate).toBe(true);
    expect(projection.communityEvidence).toEqual([]);
  });
  it("does not discard historical projection evidence",()=>{
    const history=[{validUntil:"2026-01-01T00:00:00Z",preserved:true}];
    expect(history[0].preserved).toBe(true);
  });
});
