import {tagView,target,level,type TagInput,type Target} from "./property-tags";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { preference, space, slug, type SpaceChange } from "./community-spaces";
import { topics } from "./community-topics";

export const categories = ["General", ...topics];
export const tabs = ["Latest", "Popular", "Unanswered", "My posts", "Saved", "Moderation"] as const;
type Tab = (typeof tabs)[number] | "Thread" | "Passport" | "Reliability" | "Notifications" | "Impact" | "PropertyFollow" | "EntityResolution" | "EvidenceReview" | "Contradictions" | "PassportEnrichment" | "ComparisonEnrichment" | "GraphProperty" | "GraphArea" | "GraphNodes" | "GraphIntegrity" | "AreaDiscovery" | "SavedAreas" | "AreaAmenities" | "Destinations" | "TransportRoutes" | "TransportCosts" | "AreaEvidence" | "AreaFacilities" | "SuitabilityPreferences" | "AreaComparisons" | "AreaObservations" | "AreaEvaluation";
export type Query = {
  tab: Tab;
  space?: string;
  following?: boolean;
  descendants?: boolean;
  groupId?: string;
  id?: string;
  offerId?: string;
  category?: string;
  search?: string;
};
const stamp = z.iso.datetime({ offset: true });
export const structuredContribution = z.strictObject({
  category: z.enum([
    "Property viewing","Current resident experience","Former resident experience",
    "Household expense report","Neighbourhood experience","Transport experience",
    "Property information correction",
  ]),
  subject:z.string().max(200).nullable().optional(),
  value:z.string().max(200).nullable().optional(),
  unit:z.string().max(40).nullable().optional(),
  observationPeriod:z.strictObject({
    from:z.iso.datetime({offset:true}).nullable().optional(),
    to:z.iso.datetime({offset:true}).nullable().optional(),
  }).nullable().optional(),
  sourceRelationship:z.enum(["current_resident","former_resident","recent_viewer","agent_or_landlord","neighbour","other","unknown"]).nullable().optional(),
  supportingEvidence:z.array(z.strictObject({
    kind:z.enum(["photo","document","url","record"]),
    reference:z.string().max(500),
  })).max(4).optional(),
  context:z.string().max(600).nullable().optional(),
  expense:z.strictObject({
    billingPeriod:z.string().max(60),
    householdSize:z.int().positive().nullable().optional(),
    scope:z.enum(["whole_household","individual","room","unknown"]),
    amountKind:z.enum(["actual","estimated"]),
  }).optional(),
  viewing:z.strictObject({
    condition:z.enum(["observed","landlord_supplied","agent_supplied","unknown"]),
  }).optional(),
  correction:z.strictObject({
    target:z.string().max(200),
    correction:z.string().max(600),
  }).optional(),
});
export type StructuredContribution=z.infer<typeof structuredContribution>;
const entry = z.strictObject({
  propertyTag:tagView.optional(),
  structured:structuredContribution.optional(),
  attachments:z.array(z.strictObject({
    id:z.uuid(),kind:z.enum(["property_photo","supporting_document","utility_bill","contract","other"]),
    mimeType:z.enum(["image/jpeg","image/png","image/webp","image/avif","application/pdf"]),
    sizeBytes:z.int().positive(),visibility:z.enum(["private","group","public","withdrawn"]),
    reviewState:z.enum(["pending","reviewed","pii_detected","rejected","withdrawn"]),
  })).optional(),
  space: slug.nullish(),
  spaceName: z.string().max(90).nullish(),
  id: z.uuid(),
  postId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  category: z.enum(categories),
  author: z.string().max(50),
  contributorRole: z.enum(["renter","landlord","agent"]).optional(),
  contributorVerified: z.boolean().optional(),
  mine: z.boolean(),
  body: z.string().max(1200),
  createdAt: stamp,
  updatedAt: stamp,
  revision: z.int().positive(),
  state: z.enum(["draft", "published", "hidden"]),
  photos: z.boolean(),
  liked: z.boolean(),
  saved: z.boolean(),
  likes: z.int().nonnegative(),
  replies: z.int().nonnegative(),
});
export type Entry = z.infer<typeof entry>;
const page = z.strictObject({
  items: z.array(entry).max(40),
  more: z.boolean(),
  moderator: z.boolean(),
});
const history = z.array(
  z.strictObject({ revision: z.int(), state: z.string(), body: z.string(), changed_at: stamp }),
);
export type Revision = z.infer<typeof history>[number];
export type Action =
  | {
      op: "create";
      propertyTag?:TagInput;
      space?: string;
      body: string;
      category?: string;
      draft: boolean;
      anonymous: boolean;
      postId?: string;
      parentId?: string;
      images?: string[];
      structured?:StructuredContribution;
      publish?:boolean;
      intelligence?:boolean;
      purpose?: "community_publication"|"property_intelligence";
      policyVersion?:string;
    }
  | { op:"structure";id:string;revision:number;structured:StructuredContribution }
  | { op:"approve";id:string;revision:number }
  | { op:"report";id:string;category:"harassment"|"personal_information"|"discrimination"|"fabricated_observation"|"spam"|"defamatory_allegation"|"other";reason:string }
  | { op:"appeal";reportId:string;reason:string }
  | { op:"hide_identity"|"show_identity";reason?:string }
  | { op:"permission";entryId:string;publish:boolean;intelligence:boolean;purpose:"community_publication"|"property_intelligence"|"moderation"|"correction";policyVersion:string }
  | { op:"withdraw_permission"|"delete_permission";entryId:string;correction?:string }
  | { op:"attachment";entryId:string;kind:"property_photo"|"supporting_document"|"utility_bill"|"contract"|"other";bucket:"community-property-photos"|"community-supporting-documents";objectKey:string;mimeType:"image/jpeg"|"image/png"|"image/webp"|"image/avif"|"application/pdf";sizeBytes:number;visibility?: "private"|"group"|"public";metadataRemoved:boolean }
  | { op:"moderate";entryId:string;action:"hide"|"restore"|"remove"|"reject_intelligence"|"correct"|"withdraw_attachment"|"block_identity"|"lift_block"|"dismiss";rationale:string;reportId?:string;blockedUntil?:string }
  | { op:"reliability_event";account:string;category:"Property viewing"|"Current resident experience"|"Former resident experience"|"Household expense report"|"Neighbourhood experience"|"Transport experience"|"Property information correction"|"General";eventType:"confirmed_observation"|"independent_corroboration"|"accepted_correction"|"valid_supporting_evidence"|"confirmed_inaccurate"|"duplicate_or_manipulated"|"moderation_outcome"|"review_correction";entryId?:string;sourceReference?:string;reason?:string;outcome?: "positive"|"negative"|"neutral";correctionOf?:string }
  | { op:"follow_property"|"unfollow_property";propertyId:string;notifications?: "off"|"digest"|"all" }
  | { op:"follow_location"|"unfollow_location";space:string }
  | { op:"helpful";id:string;enabled:boolean }
  | { op:"usefulness";id:string;useful:boolean;reason?:string }
  | { op:"missing_information";entryId:string;subject:string }
  | { op:"reminder";kind:"post_viewing"|"post_move";enabled:boolean;nextAt?:string }
  | { op:"mark_notification_read";id:string }
  | { op:"resolve_entity";jobId:string;propertyId:string;level:"building"|"dwelling"|"room"|"geography"|"transport";reason:string }
  | { op:"validate_candidate";candidateId:string }
  | { op:"corroborate_candidates";candidateId:string;comparableCandidateId:string }
  | { op:"contradiction_review";candidateId:string;comparableCandidateId:string }
  | { op:"publish_passport_enrichment";candidateId:string;propertyId:string }
  | { op:"invalidate_graph";targetType:"property"|"area"|"insight"|"node"|"edge";targetId:string;reason:"changed"|"expired"|"withdrawn"|"merged"|"superseded"|"conflict"|"visibility"|"deletion";source?:unknown }
  | { op:"refresh_property_graph";propertyId:string }
  | { op:"save_area";locationId:string;label?:string;notifications?: "off"|"digest"|"all" }
  | { op:"remove_saved_area";locationId:string }
  | { op:"save_destination";id?:string;kind:"work"|"school"|"university"|"other";label:string;locationId?:string;weekdays:number[];weeksPerYear:number;startTime?:string;endTime?:string;frequency?: "regular"|"occasional"|"seasonal"|"unknown";relativeImportance:number }
  | { op:"save_route_plan";destinationId:string;departureAt?:string;arrivalAt?:string;weekday?:number;overnight?:boolean;outboundModes:string[];returnModes:string[];transfers?:number;walkingMinutes?:number;status:"available"|"unknown"|"unavailable"|"impractical";unavailableReason?:string;timetableSource:"scheduled"|"real_time"|"user_entered"|"provider_estimate"|"unknown" }
  | { op:"save_transport_cost";routePlanId?:string;kind:"fare"|"pass"|"fuel"|"parking"|"toll"|"other";amountMinor?:number;currency?:string;period?: "week"|"month"|"year"|"contract";source:"confirmed"|"provider_estimate"|"user_entered"|"unknown";confirmedAt?:string;validUntil?:string;assumptions?:unknown[] }
  | { op:"save_suitability_preferences";preferences?:Record<string,unknown>;accessibilityNeeds?:unknown[];budgetStatus?:Record<string,unknown>;destinations?:unknown[];transportPreferences?:Record<string,unknown>;excludedSignals?:unknown[];policyVersion?:string }
  | { op:"save_area_comparison";id?:string;title:string;locationIds:string[];preferences?:Record<string,unknown>;tradeoffs?:unknown[];missingInformation?:unknown[];conflicts?:unknown[] }
  | { op:"retag";id:string;revision:number;propertyTag:TagInput|null }
  | { op: "edit"; id: string; revision: number; body: string }
  | { op: "publish" | "delete" | "hide" | "restore" | "remove"; id: string; revision: number }
  | { op: "like" | "bookmark"; id: string; enabled: boolean };

export function communityRepository(client: SupabaseClient, userId: string | null) {
  async function read(query: object, signal?: AbortSignal) {
    const call = client.rpc("cribwise_community_read", { p_query: query });
    const { data, error } = await (signal ? call.abortSignal(signal) : call);
    if (error) throw Error("Community unavailable");
    return data;
  }
  return {
    async areaEvidence(locationId:string,signal?:AbortSignal){
      return z.array(z.record(z.string(),z.unknown())).parse(await read({tab:"AreaEvidence",locationId},signal));
    },
    async areaFacilities(locationId:string,category?:string,signal?:AbortSignal){
      return z.array(z.record(z.string(),z.unknown())).parse(await read({tab:"AreaFacilities",locationId,category},signal));
    },
    async suitabilityPreferences(signal?:AbortSignal){
      return z.record(z.string(),z.unknown()).parse(await read({tab:"SuitabilityPreferences"},signal));
    },
    async destinations(signal?:AbortSignal){
      return z.array(z.record(z.string(),z.unknown())).parse(await read({tab:"Destinations"},signal));
    },
    async transportRoutes(signal?:AbortSignal){
      return z.array(z.record(z.string(),z.unknown())).parse(await read({tab:"TransportRoutes"},signal));
    },
    async transportCosts(signal?:AbortSignal){
      return z.array(z.record(z.string(),z.unknown())).parse(await read({tab:"TransportCosts"},signal));
    },
    async graphProperty(propertyId:string,signal?:AbortSignal){
      return z.record(z.string(),z.unknown()).parse(await read({tab:"GraphProperty",propertyId},signal));
    },
    async graphArea(areaKey:string,signal?:AbortSignal){
      return z.record(z.string(),z.unknown()).parse(await read({tab:"GraphArea",areaKey},signal));
    },
    async passportEnrichment(propertyId:string,signal?:AbortSignal){
      return z.array(z.strictObject({
        id:z.uuid(),propertyId:z.uuid(),candidateId:z.uuid(),
        taxonomyVersion:z.string(),attributeId:z.string().nullable(),
        status:z.enum(["pending","eligible","published","withheld","withdrawn"]),
        sourceRecordCount:z.int().positive(),observedFrom:stamp.nullish(),observedUntil:stamp.nullish(),
        supportingEvidence:z.array(z.json()),limitation:z.string(),publishedAt:stamp.nullish(),
        processingVersion:z.string(),
      })).parse(await read({tab:"PassportEnrichment",propertyId},signal));
    },
    async entityResolution(candidateId?:string,signal?:AbortSignal){
      return z.array(z.strictObject({
        jobId:z.uuid(),candidateId:z.uuid(),status:z.enum(["queued","resolved","ambiguous","unresolved","withdrawn"]),
        propertyId:z.uuid().nullable(),level:z.enum(["building","dwelling","room","geography","transport"]).nullable(),
        priority:z.int().min(1).max(7).nullable(),confidence:z.int().min(0).max(100),
        requiresConfirmation:z.boolean(),evidence:z.array(z.json()),
        candidates:z.array(z.strictObject({
          id:z.uuid(),propertyId:z.uuid().nullable(),level:z.enum(["building","dwelling","room","geography","transport"]),
          evidence:z.array(z.json()),confidence:z.int(),priority:z.int(),decision:z.string(),
        })),
      })).parse(await read({tab:"EntityResolution",candidateId},signal));
    },
    async notifications(signal?:AbortSignal){
      return z.array(z.strictObject({
        id:z.uuid(),kind:z.enum(["reply","discussion","property_follow","location_follow","missing_information","post_viewing_reminder","post_move_request","contributor_recognition"]),
        entryId:z.uuid().nullable(),propertyId:z.uuid().nullable(),title:z.string(),body:z.string(),
        digest:z.boolean(),readAt:stamp.nullish(),createdAt:stamp,
      })).parse(await read({tab:"Notifications"},signal));
    },
    async impact(signal?:AbortSignal){
      return z.strictObject({
        useful_reactions:z.int().nonnegative(),accepted_observations:z.int().nonnegative(),
        user_reported_usefulness:z.int().nonnegative(),missing_information_answered:z.int().nonnegative(),
        updated_at:stamp,
      }).parse(await read({tab:"Impact"},signal));
    },
    async reliability(account?:string,signal?:AbortSignal){
      return z.array(z.strictObject({
        account:z.uuid().optional(),category:z.enum([
          "Property viewing","Current resident experience","Former resident experience",
          "Household expense report","Neighbourhood experience","Transport experience",
          "Property information correction","General",
        ]),
        score:z.int().min(0).max(100),version:z.int().positive(),
        reviewedAt:stamp.nullish(),correctionRevision:z.int().nonnegative(),
        events:z.array(z.strictObject({
          id:z.uuid(),eventType:z.string(),delta:z.int(),scoreBefore:z.int(),scoreAfter:z.int(),
          scoreVersion:z.int(),status:z.enum(["active","disputed","corrected","superseded"]),
          reason:z.string().nullable().optional(),createdAt:stamp,
        })).optional(),
      })).parse(await read({tab:"Reliability",account},signal));
    },
    async passport(id:string,groupId?:string,offerId?:string,signal?:AbortSignal){
      const rows=z.array(z.strictObject({
        id:z.uuid(),body:z.string().max(1200),created_at:stamp,
        level:level.optional(),offer_id:z.uuid().nullable().optional(),audience:z.enum(["private","public","group"]).optional(),
        payload:structuredContribution.optional(),
      })).parse(await read({tab:"Passport",id,groupId,offerId},signal));
      return rows;
    },
    async targets(groupId?:string,signal?:AbortSignal){
      if(!userId)throw Error("Sign in required");
      const rows:Target[]=[];
      while(rows.length<1000){
        const page=target.array().max(100).parse(await read({tab:"Targets",groupId,after:rows.at(-1)?.id},signal));
        rows.push(...page);
        if(page.length<100)return {rows,truncated:false};
      }
      return {rows,truncated:true};
    },
    async directory(signal?: AbortSignal) {
      return space.array().parse(await read({ tab: "Directory" }, signal));
    },
    async changeSpace(target: string, change: SpaceChange) {
      if (!userId) throw Error("Sign in required");
      const { data, error } = await client.rpc("cribwise_community_preference", {
        p_change: {
          expectedUser: userId,
          space: slug.parse(target),
          field: change.field,
          value: change.value,
        },
      });
      if (error) throw Error("Could not save preferences");
      return preference.parse(data);
    },
    async list(query: Query, after?: Entry, signal?: AbortSignal) {
      const cursor = after
        ? { id: after.id, at: after.createdAt, score: query.tab === "Popular" ? after.likes : 0 }
        : undefined;
      return page.parse(await read({ ...query, cursor, limit: 20 }, signal));
    },
    async groups() {
      if (!userId) return [];
      const { data, error } = await client.from("cribwise_groups").select("id,name").order("name");
      if (error) throw Error("Groups unavailable");
      return z.array(z.object({ id: z.uuid(), name: z.string() })).parse(data);
    },
    async history(id: string, groupId?: string, before?: number) {
      return history.parse(await read({ tab: "History", id, groupId, cursor: { score: before } }));
    },
    async photos(id: string, groupId?: string) {
      return z
        .array(
          z
            .string()
            .max(180000)
            .regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/),
        )
        .max(4)
        .parse(await read({ tab: "Photos", id, groupId }));
    },
    async write(action: Action, groupId?: string) {
      if (!userId) throw Error("Sign in required");
      const { data, error } = await client.rpc("cribwise_community_write", {
        p_action: { ...action, groupId, expectedUser: userId },
      });
      if (error) throw Error("Community change unconfirmed");
      return z.uuid().parse(data);
    },
  };
}
export type CommunityRepository = ReturnType<typeof communityRepository>;
