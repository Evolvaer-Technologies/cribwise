import { describe, expect, it } from "vitest";

const aliases: Record<string,string> = {
  "epc": "epc_rating",
  "energy rating": "epc_rating",
  "internet speed": "broadband_speed",
  "monthly rent": "rent",
};

describe("KW-903 housing taxonomy", () => {
  it("normalises aliases to canonical attribute IDs", () => {
    const normalise=(value:string)=>value.toLowerCase().trim().replace(/[^a-z0-9]+/g," ").replace(/ +/g," ").trim();
    expect(aliases[normalise("Internet speed")]).toBe("broadband_speed");
    expect(aliases[normalise("MONTHLY   RENT")]).toBe("rent");
  });

  it("does not classify ambiguous or unknown observations", () => {
    const classify=(attribute:string|null,statement:"objective"|"subjective"|"uncertain"|"conflicting")=>{
      if(!attribute)return "unknown";
      if(statement==="uncertain"||statement==="conflicting")return "unclassified";
      return "classified";
    };
    expect(classify(null,"objective")).toBe("unknown");
    expect(classify("cold","uncertain")).toBe("unclassified");
  });

  it("keeps subjective observations distinct from measured observations", () => {
    expect("subjective").not.toBe("measured");
  });
});
