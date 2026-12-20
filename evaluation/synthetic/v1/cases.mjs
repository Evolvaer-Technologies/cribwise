// Synthetic inputs only. Expected amounts are hand-labelled GBP minor units.
export const conversions = [
  [14200, "week", "month", 61533],
  [12800, "week", "year", 665600],
  [99999, "month", "year", 1199988],
  [120000, "month", "week", 27692],
  [6, "year", "month", 1],
  [0, "year", "week", 0],
];
export const allocations = [
  [101, [1, 1], [51, 50]],
  [10000, [1, 2, 3], [1667, 3333, 5000]],
  [1, [1, 3], [0, 1]],
];
export const date = (day) => "2026-01-" + String(day).padStart(2, "0") + "T00:00:00Z";
// Observation day, retrieval day, expiry day, claim, value. Null expiry means unknown validity.
export const observations = [
  [1, 8, 5, "heating", "gas"],
  [6, 6, 20, "heating", "electric"],
  [7, 9, 21, "heating", "heat pump"],
  [2, 3, 8, "epc", "C"],
  [3, 4, null, "broadband", "fibre"],
  [4, 5, 18, "council_tax", null],
  [5, 6, 18, "bedrooms", 2],
];
export const fields = ["heating", "epc", "broadband", "council_tax", "bedrooms", "utility_expenses"];
export const access = [
  ["owner", "private", true],
  ["other", "private", false],
  ["anon", "private", false],
  ["anon", "public", true],
  ["owner", "public", true],
  ["other", "public", true],
  ["owner", "restricted", false],
  ["other", "restricted", false],
  ["anon", "restricted", false],
];
export const jobs = [
  ["resolve_property_identity", "success"],
  ["refresh_official_records", "retry"],
  ["refresh_location", "success"],
  ["process_community_observation", "success"],
  ["recalculate_derived_intelligence", "retry"],
  ["invalidate_insights", "success"],
  ["refresh_location", "permanent"],
];
export const config = { version: "synthetic/v1", day: 10, warmup: 5, samples: 30, concurrency: 2 };

export const evidenceFusionCases = [
  {
    name:"missing unit remains reviewable",
    candidate:{attribute:"rent",value:{amount:180,currency:"GBP"},unit:null,periodFrom:"2026-01-01T00:00:00Z",periodTo:null},
    expected:"review",
  },
  {
    name:"postcode alone does not resolve identity",
    candidate:{subject:"M14 6XX",attribute:"broadband_speed",value:{mbps:100},unit:"Mbps"},
    expected:"unresolved",
  },
  {
    name:"different periods are preserved",
    candidate:{periodFrom:"2025-01-01T00:00:00Z",value:"warm"},
    comparable:{periodFrom:"2026-01-01T00:00:00Z",value:"cold"},
    expected:"different_period",
  },
  {
    name:"duplicate text is not independent corroboration",
    candidate:{rawTextReference:"Repeated text",value:"damp"},
    comparable:{rawTextReference:"Repeated text",value:"damp"},
    expected:"duplicate",
  },
  {
    name:"unusual plausible experience is not implausible",
    candidate:{attribute:"thermal_comfort",value:"always warm",unit:null,statementType:"subjective"},
    expected:"subjective_or_review",
  },
];

export const transportEvaluationCases = [
  {
    name:"overnight Sunday shift",
    outbound:"22:00",return:"06:00",
    expected:"available",
  },
  {
    name:"missing service gap",
    departures:[],expected:"unavailable",
  },
  {
    name:"multiple destinations",
    destinations:["work","school","university","other"],
    expected:"evaluated_separately",
  },
  {
    name:"missing fare",
    fareStatus:"missing",expected:"unknown_cost",
  },
  {
    name:"timetable change",
    timetableStatus:"real_time",datedException:true,
    expected:"exception_applied",
  },
  {
    name:"inaccessible route",
    walkingRequired:true,accessibleRoute:false,
    expected:"impractical",
  },
];

export const areaEvaluationCases = [
  {name:"postcode matching",metric:"location_matching",expected:"precision_and_accuracy_reported"},
  {name:"journey provider failure",metric:"journey_calculation",expected:"partial_or_unknown"},
  {name:"provider coverage",metric:"provider_coverage",expected:"known_dependencies"},
  {name:"fresh environmental data",metric:"data_freshness",expected:"observed_and_validity_dates"},
  {name:"area-level precision",metric:"geographic_precision",expected:"no_property_safety_claim"},
  {name:"user usefulness",metric:"user_usefulness",humanAnnotated:true,expected:"separate_real_world_result"},
];
