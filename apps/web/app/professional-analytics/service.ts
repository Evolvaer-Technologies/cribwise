import {
  professionalAnalyticsReport,
  type AnalyticsDataRange,
  type AnalyticsScope,
  type ProfessionalAnalyticsReport,
} from "@evolvaer/contracts";
import { supabase } from "../../lib/supabase-browser";

export const professionalAnalyticsEnabled =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_PROFESSIONAL_ANALYTICS === "fixture";
export const realProfessionalAnalyticsEnabled =
  process.env.NEXT_PUBLIC_PROFESSIONAL_ANALYTICS_REAL === "fixture";

export type AnalyticsFilter = {
  range: AnalyticsDataRange;
  scope: AnalyticsScope;
  propertyId: string;
  category: string;
};

const fixtureIds = [
  "10000000-0000-4000-8000-000000000401",
  "10000000-0000-4000-8000-000000000402",
  "10000000-0000-4000-8000-000000000403",
  "10000000-0000-4000-8000-000000000404",
];
const names = ["Oak House","The Mill","Harbour Loft","Kelvin Court"];
const areas = ["Fallowfield","Salford Quays","Harbourside","West End"];
const minimumCohort = 10;
export const exampleProperties = names.map((name,index)=>({name,listingId:fixtureIds[index]}));

// Independent synthetic enquiry cohorts. Linked counts exclude direct viewing requests.
export function exampleEnquiries(range:AnalyticsDataRange, propertyId:string) {
  const days = parseInt(range,10);
  const scale = (count:number)=>Math.round(count*days/30);
  const selected = fixtureIds.flatMap((id,index)=>propertyId==="all" || propertyId===id ? [index] : []);
  const sum = (values:number[])=>selected.reduce((total,index)=>total+scale(values[index]),0);
  return {
    previous:sum([18,11,6,3]), current:sum([22,13,7,4]),
    linked:sum([11,6,3,1]), requests:sum([17,12,6,3]),
  };
}

function bucket(label: string, value: number) {
  return { label, value, sampleSize: value, suppressed: value < minimumCohort };
}

export function professionalAnalyticsReportFixture(
  account: string,
  filter: AnalyticsFilter,
  now: number = Date.now(),
): ProfessionalAnalyticsReport {
  const to = new Date(now);
  const days = { "7d": 7, "30d": 30, "90d": 90, "365d": 365 }[filter.range];
  const from = new Date(now - (days - 1) * 86400000);
  const trend = Array.from({ length: days }, (_, index) => {
    const date = new Date(from.getTime() + index * 86400000);
    const value = 18 + ((index + account.length) % 9);
    return { date: date.toISOString().slice(0, 10), total: value * 4, unique: value };
  });
  const metric = (key: string, label: string, total: number) => ({
    key, label, total, unique: Math.round(total * 0.68),
    suppressed: total < minimumCohort,
  });
  const properties = names.map((name, index) => {
    const propertyTrend = trend.map((point, pointIndex) => ({
      date: point.date,
      total: Math.max(0, point.total - index * 11 - (pointIndex % 3) * 2),
      unique: Math.max(0, point.unique - index * 2),
    }));
    const totalBase = Math.round([1840, 1260, 680, 420][index]*days/30);
    const enquiries = exampleEnquiries(filter.range,fixtureIds[index]);
    return {
      listingId: fixtureIds[index],
      name,
      area: areas[index],
      category: ["Property walkthrough","Price reduction","New availability","Viewing opportunity"][index],
      activeStatuses: index === 3 ? 0 : index + 1,
      metrics: [
        metric("impressions","Impressions",totalBase),
        metric("qualified_views","Qualified status views",Math.round(totalBase * 0.31)),
        metric("details","Property details visits",Math.round(totalBase * 0.16)),
        metric("saves","Property saves",Math.round(totalBase * 0.07)),
        metric("comparisons","Comparison additions",Math.round(totalBase * 0.05)),
        metric("group_shares","Group shares",Math.round(totalBase * 0.025)),
        metric("enquiries","Enquiries",enquiries.current),
        metric("viewings","Viewing requests",enquiries.requests),
      ],
      trend: propertyTrend,
    };
  }).filter((property) =>
    filter.propertyId === "all" || fixtureIds.includes(filter.propertyId) && property.listingId === filter.propertyId);
  const statuses = [
    {
      id:"20000000-0000-4000-8000-000000000401",
      listingId:fixtureIds[0],
      category:"Property walkthrough" as const,
      state:"published" as const,
      publishedAt:new Date(now-86400000).toISOString(),
      expiresAt:new Date(now+4*86400000).toISOString(),
      mediaCompletion:82,
      averageDurationSeconds:24,
      metrics:[metric("views","Qualified views",612),metric("details","Details visits",145),metric("saves","Saves",44)],
    },
    {
      id:"20000000-0000-4000-8000-000000000402",
      listingId:fixtureIds[1],
      category:"Price reduction" as const,
      state:"expired" as const,
      publishedAt:new Date(now-8*86400000).toISOString(),
      expiresAt:new Date(now-86400000).toISOString(),
      mediaCompletion:68,
      averageDurationSeconds:18,
      metrics:[metric("views","Qualified views",391),metric("details","Details visits",102),metric("comparisons","Comparison additions",31)],
    },
  ].filter((status) => properties.some(home => home.listingId === status.listingId) && Date.parse(status.publishedAt) >= from.getTime() && (filter.category === "all" || status.category === filter.category));

  const portfolioMetrics = (properties[0]?.metrics ?? []).map(({key,label},index)=>
    metric(key,label,properties.reduce((sum,property)=>sum+property.metrics[index].total,0)));
  const report = {
    range: filter.range,
    scope: filter.scope,
    portfolioMetrics,
    trend: filter.propertyId==="all" ? trend : properties[0]?.trend ?? [],
    properties,
    statuses,
    demand:{
      geography:[bucket("Manchester",168),bucket("Birmingham",82),bucket("Leeds",64),bucket("Bristol",5)],
      propertyTypes:[bucket("Flat",148),bucket("House",116),bucket("Shared house",92),bucket("Studio",41)],
      bedrooms:[bucket("1 bed",58),bucket("2 beds",126),bucket("3 beds",101),bucket("4+ beds",73)],
      rentBands:[bucket("£0–£125/wk",72),bucket("£126–£175/wk",144),bucket("£176–£225/wk",96),bucket("£226+/wk",24)],
      availability:[bucket("Immediate",54),bucket("1–3 months",162),bucket("Next academic term",88),bucket("Flexible",6)],
      requirements:[bucket("Bills included",121),bucket("Garden",96),bucket("Step-free",38),bucket("Parking",9)],
      sampleSize:420,
      minimumCohort,
      dateRange:{from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10)},
      freshness:new Date(now-2*3600000).toISOString(),
      methodology:"Illustrative Kribwise platform demand from synthetic eligible interactions. Not a whole-market estimate.",
    },
    generatedAt:new Date(now).toISOString(),
    synthetic:true as const,
  };
  return professionalAnalyticsReport.parse(report);
}

export function professionalAnalyticsScopeLabel(scope: AnalyticsScope) {
  return { portfolio:"Portfolio",property:"Property",status:"Status",category:"Category" }[scope];
}

export async function professionalAnalyticsReportLive(
  filter: AnalyticsFilter,
): Promise<ProfessionalAnalyticsReport> {
  if (!supabase) throw new Error("Analytics unavailable");
  const to = new Date();
  const days = { "7d":7,"30d":30,"90d":90,"365d":365 }[filter.range];
  const from = new Date(to.getTime()-(days-1)*86400000);
  const fromDate = from.toISOString().slice(0,10);
  const toDate = to.toISOString().slice(0,10);
  const listingId = filter.propertyId==="all" ? null : filter.propertyId;
  const category = filter.category==="all" ? null : filter.category;
  const [reportResult,demandResult] = await Promise.all([
    supabase.rpc("cribwise_professional_analytics_report",{
      p_from:fromDate,p_to:toDate,p_listing_id:listingId,p_category:category,
    }),
    supabase.rpc("cribwise_demand_intelligence",{p_from:fromDate,p_to:toDate}),
  ]);
  if (reportResult.error || demandResult.error) throw new Error("Analytics unavailable");

  const reportData = reportResult.data as {
    metrics?: Array<{eventName:string;total:number|null;unique:number|null;suppressed:boolean}>;
    trend?: Array<{date:string;total:number;unique:number}>;
  };
  const demand = demandResult.data as {
    suppressed?:boolean;
    intentCount?:number;
    uniqueUsers?:number;
    minimumCohort?:number;
    dateRange?:{from:string;to:string};
    freshness?:string;
    methodology?:string;
    buckets?:{
      geography?:Array<{label:string;value:number;suppressed:boolean}>;
      bedrooms?:Array<{label:string;value:number;suppressed:boolean}>;
      rentBands?:Array<{label:string;value:number;suppressed:boolean}>;
    };
  };
  const bucket = (row:{label:string;value:number;suppressed:boolean}|undefined) => ({
    label:row?.label ?? "Unavailable",
    value:row?.value ?? 0,
    sampleSize:row?.value ?? 0,
    suppressed:row?.suppressed ?? true,
  });
  const metricLabels:Record<string,string> = {
    feed_exposure:"Impressions",
    qualified_status_view:"Qualified status views",
    property_details:"Property details visits",
    save:"Property saves",
    comparison:"Comparison additions",
    group_share:"Group shares",
    enquiry:"Enquiries",
    viewing_request:"Viewing requests",
  };
  const metrics=(reportData.metrics??[]).map(row=>({
    key:row.eventName,
    label:metricLabels[row.eventName]??row.eventName,
    total:row.total??0,
    unique:row.unique??0,
    suppressed:row.suppressed || row.total===null || row.unique===null,
  }));
  const geography=(demand.buckets?.geography??[]).map(bucket);
  const bedrooms=(demand.buckets?.bedrooms??[]).map(bucket);
  const rentBands=(demand.buckets?.rentBands??[]).map(bucket);
  const emptyDemandBucket=(label:string):ReturnType<typeof bucket> =>
    ({label,value:0,sampleSize:0,suppressed:true});
  const report:ProfessionalAnalyticsReport={
    range:filter.range,
    scope:filter.scope,
    portfolioMetrics:metrics,
    trend:(reportData.trend??[]).map(row=>({
      date:row.date,total:row.total,unique:row.unique,
    })),
    properties:[],
    statuses:[],
    demand:{
      geography:geography.length?geography:[emptyDemandBucket("Unavailable")],
      propertyTypes:[emptyDemandBucket("Unavailable")],
      bedrooms:bedrooms.length?bedrooms:[emptyDemandBucket("Unavailable")],
      rentBands:rentBands.length?rentBands:[emptyDemandBucket("Unavailable")],
      availability:[emptyDemandBucket("Unavailable")],
      requirements:[emptyDemandBucket("Unavailable")],
      sampleSize:demand.intentCount??0,
      minimumCohort:demand.minimumCohort??10,
      dateRange:{from:demand.dateRange?.from??fromDate,to:demand.dateRange?.to??toDate},
      freshness:demand.freshness??new Date().toISOString(),
      methodology:demand.methodology??"Kribwise platform demand from eligible active housing intentions.",
    },
    generatedAt:new Date().toISOString(),
    synthetic:false,
  };
  return professionalAnalyticsReport.parse(report);
}
