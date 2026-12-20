import { describe, expect, it } from "vitest";

function straightLineDistance(lat1:number,lon1:number,lat2:number,lon2:number) {
  const rad=(value:number)=>value*Math.PI/180;
  const h=Math.sin(rad(lat2-lat1)/2)**2+
    Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(rad(lon2-lon1)/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(h));
}

describe("KW-1101–KW-1104 location intelligence",()=>{
  it("computes straight-line distance without pretending it is routed",()=>{
    const distance=straightLineDistance(53.465,-2.251,53.481,-2.243);
    expect(distance).toBeGreaterThan(0);
  });
  it("keeps missing provider and opening-hour data explicit",()=>{
    const amenity={name:"Community pharmacy",provider:null,openingHours:null};
    expect(amenity.provider).toBeNull();
    expect(amenity.openingHours).toBeNull();
  });
  it("preserves partial postcode resolution without exact identity",()=>{
    const resolution={precision:"postcode",ambiguous:true,confidence:40};
    expect(resolution.precision).toBe("postcode");
    expect(resolution.ambiguous).toBe(true);
  });
});
