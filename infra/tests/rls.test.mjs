import {validatePulse,validateQueue} from "./phase10.mjs";
import { administration } from "./administration.mjs";
import { postMoveTests } from "./post-move.mjs";
import { livingTests } from "./living.mjs";
import { partnerTests } from "./partners.mjs";
import { externalApiTests } from "./external-api.mjs";
import { relocationTests } from "./relocation.mjs";
import { communitySpaces } from "./community-spaces.mjs";
import { communityTests } from "./community.mjs";
import { businessTests } from "./business.mjs";
import { propertyDatabase } from "./property-database.mjs";
import { processAccountDeletionBatch } from "../workers/account-deletion.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { database, sql } from "./database.mjs";

const [a, b, c, d, group, other] = Array.from({ length: 6 }, () => randomUUID());
const insertGroup = "insert into cribwise_groups(id,name,owner_id) values($1,'Test household',$2)";
const invite = "select create_cribwise_group_invite($1) as token";
const accept = "select accept_cribwise_group_invite($1) as joined";
const remove = "select remove_cribwise_group_member($1,$2)";
const share = `insert into cribwise_group_comparisons(group_id,creator_id,title,option_a,option_b)
  values($1,$2,'Shared pair','{"displayName":"Oak","notes":"Synthetic"}','{"displayName":"Mill"}') returning id`;
const denied = (client, query, args = []) =>
  assert.rejects(client.query(query, args), { code: "42501" });
const unavailable = { code: "P0001", message: "Invitation unavailable or expired" };
async function count(client, query, n, args = []) {
  assert.equal((await client.query(query, args)).rowCount, n, query);
}

test("Kribwise database boundaries", { timeout: 60000 }, async (t) => {
  const { admin, connect } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  if (!process.env.KW_SUPABASE_CI) {
    // Exercise a preinstalled extension, as on managed Supabase. The fresh
    // migration suite separately covers installation in public by 049.
    await admin.query("create schema extensions; create extension pgcrypto with schema extensions");
    // Match current Auth's generated confirmation field without editing its
    // upstream bootstrap fixture. Only email verification is used here.
    await admin.query(`alter table auth.users drop column confirmed_at,
      add column email_confirmed_at timestamptz;
      alter table auth.users add column confirmed_at timestamptz
        generated always as (email_confirmed_at) stored`);
    for (const file of migrations) {
      await admin.query(sql("../migrations/" + file));
      // Simulate managed default table grants on the pre-upgrade schema.
      if (file === "037_grounded_assistant_privacy.sql")
        await admin.query(`grant all on public.cribwise_ai_conversations,
          public.cribwise_tenancy_documents to service_role`);
    }
  }
  await t.test("pgcrypto bindings preserve extension placement and restrict compatibility functions", async () => {
    const { rows: [extension] } = await admin.query(
      "select extnamespace::regnamespace::text as location from pg_extension where extname='pgcrypto'",
    );
    if (!process.env.KW_SUPABASE_CI) assert.equal(extension.location, "extensions");
    assert.ok(["public", "extensions"].includes(extension.location));
    if (extension.location === "extensions") {
      const { rows } = await admin.query(`
        select public.digest('fixture','sha256') = extensions.digest('fixture','sha256') as matches,
          octet_length(public.gen_random_bytes(32)) as bytes`);
      assert.deepEqual(rows, [{ matches: true, bytes: 32 }]);
      for (const role of ["anon", "authenticated", "service_role"]) {
        const result = await admin.query(`
          select has_function_privilege($1, 'public.digest(text,text)', 'execute') as digest,
            has_function_privilege($1, 'public.gen_random_bytes(integer)', 'execute') as random`, [role]);
        assert.deepEqual(result.rows, [{ digest: false, random: false }], role);
      }
    }
  });
  await admin.query(sql("../staging/catalogue.sql"));
  const metadata = { role: "owner", owner_id: a, group_id: group, sub: a, cribwise: { admin: true } };
  async function actor(id) {
    const client = await connect();
    const role = id ? "authenticated" : "anon";
    if (id)
      await admin.query("insert into auth.users(id,raw_user_meta_data) values($1,$2)", [id, metadata]);
    await client.query("set role " + role);
    await client.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
    await client.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ role, sub: id, user_metadata: metadata }),
    ]);
    const result = await client.query(
      "select current_user, auth.uid() as uid, rolsuper,rolbypassrls from pg_roles where rolname=current_user",
    );
    assert.deepEqual(result.rows[0], {
      current_user: role,
      uid: id ?? null,
      rolsuper: false,
      rolbypassrls: false,
    });
    return client;
  }
  const [anon, owner, member, outsider, racer] = [
    await actor(),
    await actor(a),
    await actor(b),
    await actor(c),
    await actor(d),
  ];
  await t.test("viewings enforce ownership, idempotency, revision conflicts and tombstones",async()=>{
    const id=randomUUID(),op=randomUUID();
    const save="select save_cribwise_mobile_viewing($1,$2,$3,$4,$5) as result";
    const args=[a,id,0,op,{title:"Viewing",notes:"private",checks:["cost"]}];
    for(const other of [anon,member]) {
      await assert.rejects(other.query(save,args));
      await assert.rejects(other.query("select cribwise_mobile_viewings($1)",[a]));
    }
    const first=(await owner.query(save,args)).rows[0].result;
    assert.equal(first.revision,1);
    assert.deepEqual((await owner.query(save,args)).rows[0].result,first);
    const competing=(await owner.query(save,[a,id,0,randomUUID(),null])).rows[0].result;
    assert.equal(competing.conflict,true);
    assert.equal(competing.document.notes,"private");
    await assert.rejects(owner.query(save,[a,id,1,randomUUID(),{...args[4],image:"sensitive"}]));
    await owner.query(save,[a,id,1,randomUUID(),null]);
    assert.equal((await owner.query("select cribwise_mobile_viewings($1) as v",[a])).rows[0].v[0].document,null);
    await assert.rejects(owner.query("select * from private.mobile_viewings"));
  });
  await t.test("only a trusted store verifier may issue a bounded grant",async()=>{
    const buyer=randomUUID();
    const person=await actor(buyer);
    const verify="select verify_cribwise_store_access($1,now()+interval '1 year',clock_timestamp())";
    const access="select check_cribwise_capability('living.plus',null) as allowed";
    await assert.rejects(person.query(verify,[buyer]));
    assert.equal((await person.query(access)).rows[0].allowed,false);
    await admin.query(verify,[buyer]);
    assert.equal((await person.query(access)).rows[0].allowed,true);
    assert.equal((await admin.query("select expires_at<=now()+interval '1 hour' as capped from cribwise_commerce.entitlement_grants where account_id=$1",[buyer])).rows[0].capped,true);
    await admin.query("select verify_cribwise_store_access($1,null,clock_timestamp())",[buyer]);
    assert.equal((await person.query(access)).rows[0].allowed,false);
    await admin.query("delete from auth.users where id=$1",[buyer]);
  });
  await communityTests(t, { admin, anon, owner, member, outsider, a, b, c });
  await communitySpaces(t, { admin, anon, owner, member, a, b });
  await businessTests(t, { admin, owner, member, outsider, a, b, c });
  await relocationTests(t, { admin, owner, member, outsider, racer, a, b, c });
  await externalApiTests(t, { admin, connect, owner, member });
  await partnerTests(t, { admin, owner, member, anon, connect });
  await livingTests(t, { admin, owner, member, outsider, anon, a, b });
  await postMoveTests(t, { admin, owner, member, a });
  await t.test("reports are private and only reviewers can issue corrections", async () => {
    const table = "public.cribwise_explanation_feedback";
    const insert = "insert into " + table + "(area,topic,version,mode,reason) values ('homes','epc',1,'deterministic','incorrect')";
    await assert.rejects(anon.query(insert), { code: "42501" });
    const { rows: [report] } = await owner.query(insert + " returning *");
    assert.equal(report.user_id, a);
    assert.equal(report.status, "pending");
    await count(member, "select * from " + table, 0);
    await assert.rejects(owner.query("update " + table + " set status='dismissed'"), { code: "42501" });
    await assert.rejects(owner.query("insert into " + table + "(user_id,status) values ($1,'corrected')", [b]), { code: "42501" });
    await assert.rejects(owner.query(insert.replace("incorrect", "verified")), { code: "23514" });
    await admin.query("update " + table + " set status='corrected',reviewed_at=now(),correction='Check date' where id=$1", [report.id]);
    await count(owner, "select * from " + table + " where correction='Check date'", 1);
    await count(outsider, "select * from " + table, 0);
    await owner.query(insert.replace("incorrect", "not_useful"));
    await owner.query(insert.replace("incorrect", "useful"));
    const scores = await admin.query(sql("../../evaluation/explanation-usefulness.sql"));
    assert.equal(scores.rowCount, 1);
    assert.equal(Number(scores.rows[0].ratings), 1);
    assert.equal(Number(scores.rows[0].useful_fraction), 1);
  });
  await t.test("owner can create a group and return it in the same statement", async () => {
    await count(owner, insertGroup + " returning id,name,owner_id", 1, [group, a]);
  });
  await t.test("RLS enabled on all application tables and no client TRUNCATE grants", async () => {
    const rows = (
      await admin.query(`select relname,relrowsecurity,
      has_table_privilege('authenticated',oid,'truncate') or has_table_privilege('anon',oid,'truncate') as truncate_grant
      from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'cribwise%'`)
    ).rows;
    assert.equal(rows.length, 52);
    for (const row of rows) {
      assert.ok(row.relrowsecurity, row.relname);
      assert.equal(row.truncate_grant, false, row.relname);
    }
  });

  await t.test("housing profiles enforce ownership, versioning and private defaults", async () => {
    const insert = `insert into cribwise_housing_profiles(
      account_id,name,household_type,weekly_budget,preferred_areas,hard_constraints,weighted_preferences,is_default
    ) values($1,$2,'individual',145,'["Leeds"]','[{"id":"rent","field":"weekly_rent","operator":"at_most","value":145}]',
      '[{"id":"beds","field":"bedrooms","desiredValue":2,"weight":4,"direction":"prefer_more","source":"explicit"}]',$3)
      returning id,version`;
    const created = (await owner.query(insert, [a, "My solo search", true])).rows[0];
    const second = (await owner.query(insert, [a, "Work commute", false])).rows[0];
    await count(owner, "select * from cribwise_housing_profiles where account_id=$1", 2, [a]);
    await count(member, "select * from cribwise_housing_profiles where account_id=$1", 0, [a]);
    await count(outsider, "select * from cribwise_housing_profiles", 0);
    await count(owner, "select * from cribwise_housing_profile_versions where profile_id=$1", 1, [created.id]);
    await count(member, "select * from cribwise_housing_profile_versions where profile_id=$1", 0, [created.id]);
    await denied(owner, "update cribwise_housing_profile_versions set version=99 where profile_id=$1", [created.id]);
    await denied(owner, `insert into cribwise_housing_feedback_events(
      account_id,profile_id,profile_version,event_type,subject_listing_id
    ) select $1,$2,version,'shortlist_add',(select id from cribwise_listings limit 1)
      from cribwise_housing_profiles where id=$2`, [a, created.id]);
    const optedIn = (await owner.query(`update cribwise_housing_profiles
      set feedback_processing_allowed=true where id=$1 returning version`, [created.id])).rows[0];
    const listingId = (await admin.query("select id from cribwise_listings limit 1")).rows[0].id;
    const event = `insert into cribwise_housing_feedback_events(
      account_id,profile_id,profile_version,event_type,subject_listing_id
    ) values($1,$2,$3,'shortlist_add',$4) returning id`;
    const eventId = (await owner.query(event, [a, created.id, optedIn.version, listingId])).rows[0].id;
    await count(member, "select * from cribwise_housing_feedback_events where id=$1", 0, [eventId]);
    await count(owner, "select * from cribwise_housing_feedback_events where profile_id=$1", 1, [created.id]);
    await count(owner, "select * from cribwise_housing_profile_versions where profile_id=$1", 2, [created.id]);
    await count(owner, "delete from cribwise_housing_feedback_events where id=$1", 1, [eventId]);
    const disposableListing = (await admin.query(`insert into cribwise_listings(
      name,area,rent,bills,weeks,commute,beds,move,source,listing_url,image_url,published
    ) values('Feedback test','Test area',100,0,51,'12 min walk',1,'Sep 2027','OpenRent',
      'https://example.invalid/feedback-test','https://example.invalid/feedback-test.jpg',true)
      returning id`)).rows[0].id;
    const cascadeEventId = (await owner.query(event, [
      a, created.id, optedIn.version, disposableListing,
    ])).rows[0].id;
    await admin.query("delete from cribwise_listings where id=$1", [disposableListing]);
    await count(owner, "select * from cribwise_housing_feedback_events where id=$1", 0, [cascadeEventId]);
    await assert.rejects(owner.query(`insert into cribwise_housing_feedback_events(
      account_id,profile_id,profile_version,event_type,subject_listing_id,reason
    ) values($1,$2,$3,'recommendation_rejection',$4,'protected_trait')`,
      [a, created.id, optedIn.version, listingId]), { code: "23514" });
    await denied(member, "insert into cribwise_housing_profiles(account_id,name,household_type) values($1,'Forged','individual')", [a]);
    await assert.rejects(owner.query("update cribwise_housing_profiles set account_id=$1 where id=$2", [c, created.id]), {
      code: "P0001",
      message: "Profile ownership and identity cannot be changed",
    });
    await owner.query("update cribwise_housing_profiles set weekly_budget=160 where id=$1", [created.id]);
    const updated = (await owner.query("select version,weekly_budget from cribwise_housing_profiles where id=$1", [created.id])).rows[0];
    assert.deepEqual(updated, { version: 3, weekly_budget: 160 });
    await denied(owner, `insert into cribwise_housing_feedback_events(
      account_id,profile_id,profile_version,event_type,subject_listing_id
    ) values($1,$2,$3,'shortlist_add',$4)`, [a, created.id, optedIn.version, listingId]);
    const resetEventVersion = (await owner.query(event, [a, created.id, updated.version, listingId])).rows[0].id;
    await assert.rejects(owner.query("select reset_cribwise_housing_profile($1,$2)", [created.id, optedIn.version]), {
      code: "P0001",
      message: "Profile changed or unavailable",
    });
    await owner.query("select reset_cribwise_housing_profile($1,$2)", [created.id, updated.version]);
    const reset = (await owner.query(`select version,weekly_budget,preferred_areas,hard_constraints,
      weighted_preferences,destination_preferences,financial_preferences,
      recommendations_enabled,feedback_processing_allowed,onboarding_completed
      from cribwise_housing_profiles where id=$1`, [created.id])).rows[0];
    assert.deepEqual(reset, {
      version: 4,
      weekly_budget: null,
      preferred_areas: [],
      hard_constraints: [],
      weighted_preferences: [],
      destination_preferences: [],
      financial_preferences: {
        maximumMonthlyExpenditureMinor: null,
        upfrontAffordabilityMinor: null,
        monthlyContributionMinor: null,
        monthlyBufferMinor: null,
      },
      recommendations_enabled: true,
      feedback_processing_allowed: false,
      onboarding_completed: false,
    });
    await count(owner, "select * from cribwise_housing_feedback_events where id=$1", 0, [resetEventVersion]);
    await count(owner, "select * from cribwise_housing_profile_versions where profile_id=$1", 4, [created.id]);
    await assert.rejects(owner.query("select set_cribwise_housing_profile_default($1,$2)", [second.id, 99]), {
      code: "P0001",
      message: "Profile changed or unavailable",
    });
    await owner.query("select set_cribwise_housing_profile_default($1,$2)", [second.id, second.version]);
    await count(owner, "select * from cribwise_housing_profiles where account_id=$1 and is_default", 1, [a]);
    await count(member, "delete from cribwise_housing_profiles where id=$1", 0, [created.id]);
    await count(owner, "delete from cribwise_housing_profiles where id=$1", 1, [created.id]);
    await count(owner, "select * from cribwise_housing_profile_versions where profile_id=$1", 0, [created.id]);
  });

  await t.test("fixed definer paths and narrowly granted execution", async () => {
    const rows = (
      await admin.query(`select p.proname,p.prosecdef,p.proconfig,
      has_function_privilege('anon',p.oid,'execute') as anon_exec,
      has_function_privilege('authenticated',p.oid,'execute') as user_exec,
      pg_get_userbyid(p.proowner) as owner
      from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace)
      and p.proname like '%cribwise%'`)
    ).rows;
    assert.deepEqual(rows.map((r) => r.proname).sort(), [
      "cribwise_mobile_viewings",
      "save_cribwise_mobile_viewing",
      "verify_cribwise_store_access",
      "cribwise_growth",
      "cribwise_growth_summary",
      "cribwise_area_guides",
      "cribwise_operations",
      "cribwise_contributor_notices",
      "cribwise_privacy_requests",
      "cribwise_admin_overview",
      "cribwise_admin_support",
      "cribwise_admin_search",
      "cribwise_admin_matches",
      "cribwise_admin_match",
      "cribwise_admin_evidence",
      "cribwise_admin_contributor_verification",
      "cribwise_admin_contributor_verification_v105",
      "cribwise_admin_contributor_role",
      "cribwise_set_contributor_role",
      "cribwise_contributor_profile",
      "cribwise_request_contributor_role",
      "cribwise_can_review_contributor_documents",
      "cribwise_cleanup_assert_storage",
      "cribwise_cleanup_path_absent",
      "cribwise_cleanup_path_safe",
      "cribwise_guard_cleanup_deletion_request",
      "claim_cribwise_contributor_cleanup",
      "fail_cribwise_contributor_cleanup",
      "finalize_cribwise_contributor_cleanup",
      "cribwise_is_community_moderator",
      "cribwise_request_contributor_verification",
      "cribwise_verified_listing_ids",
      "cribwise_api_usage",
      "close_cribwise_residence",
      "correct_cribwise_contribution",
      "remove_cribwise_utility",
      "save_cribwise_home_entry",
      "delete_cribwise_home_entry",
      "cribwise_home_journal",
      "save_cribwise_home_forecast",
      "evaluate_cribwise_home_cost",
      "cribwise_home_history",
      "delete_cribwise_home_result",
      "cribwise_living_plus",
      "share_cribwise_living_outcome",
      "join_cribwise_living_pilot",
      "cribwise_living_choices",
      "withdraw_cribwise_living_study",
      "export_cribwise_residence",
      "create_cribwise_residence",
      "list_cribwise_residences",
      "invite_cribwise_resident",
      "join_cribwise_residence",
      "remove_cribwise_resident",
      "delete_cribwise_residence",
      "add_cribwise_home_expense",
      "confirm_cribwise_home_share",
      "record_cribwise_home_contribution",
      "stop_cribwise_home_expense",
      "cribwise_home_documents",
      "update_cribwise_tenancy",
      "record_cribwise_home_utility",
      "list_cribwise_home_expenses",
      "list_cribwise_partner_services",
      "open_cribwise_partner_service",
      "cribwise_partner_permissions",
      "withdraw_cribwise_partner_consent",
      "record_cribwise_partner_event",
      "cribwise_partner_feedback",
      "clear_cribwise_partner_feedback",
      "purge_cribwise_partner_data",
      "manage_cribwise_sandbox_key",
      "submit_cribwise_api_pilot",
      "admit_cribwise_sandbox",
      "record_cribwise_api_health",
      "begin_cribwise_product_request",
      "issue_cribwise_api_key",
      "list_cribwise_api_keys",
      "revoke_cribwise_api_key",
      "begin_cribwise_api_request",
      "finish_cribwise_api_request",
      "accept_cribwise_employee_invitation",
      "accept_cribwise_group_invite",
      "activate_cribwise_business",
      "add_cribwise_group_owner",
      "add_cribwise_programme_participant",
      "associate_cribwise_programme_workplace",
      "apply_cribwise_payment_webhook",
      "attach_cribwise_checkout_session",
      "cancel_cribwise_account_deletion",
      "check_cribwise_capability",
      "complete_cribwise_notification_email",
      "configure_cribwise_organization",
      "configure_cribwise_price",
      "configure_cribwise_product",
      "configure_cribwise_product_capability",
      "configure_cribwise_usage_policy",
      "create_cribwise_business_shift",
      "create_cribwise_business_workplace",
      "create_cribwise_commerce_purchase",
      "create_cribwise_employee_invitation",
      "create_cribwise_relocation_programme",
      "create_cribwise_email_unsubscribe_token",
      "create_cribwise_group_invite",
      "create_cribwise_monitor_profile_subscription",
      "create_cribwise_monitor_subscription",
      "cribwise_assistant_retrieve",
      "cribwise_community_preference",
      "cribwise_community_read",
      "cribwise_community_write",
      "cribwise_member_group_ids",
      "cribwise_passport",
      "cribwise_review_duplicate",
      "delete_cribwise_group",
      "delete_cribwise_monitor_subscription",
      "finish_cribwise_usage",
      "get_cribwise_group_budget_totals",
      "get_cribwise_notification_preferences",
      "get_cribwise_purchase_status",
      "grant_cribwise_promotion",
      "leave_cribwise_group",
      "list_cribwise_business_members",
      "list_cribwise_business_organizations",
      "list_cribwise_business_sponsorships",
      "list_cribwise_business_workplaces",
      "list_cribwise_commercial_catalog",
      "list_cribwise_commercial_entitlements",
      "list_cribwise_monitor_alerts",
      "list_cribwise_monitor_profile_subscriptions",
      "list_cribwise_monitor_subscriptions",
      "list_cribwise_relocation_programmes",
      "mark_cribwise_monitor_alert_read",
      "prepare_cribwise_notification_email",
      "process_cribwise_account_deletions",
      "purge_cribwise_ai_data",
      "record_cribwise_monitor_financial_snapshot",
      "register_cribwise_business",
      "register_cribwise_notification_device",
      "remove_cribwise_group_member",
      "request_cribwise_account_deletion",
      "reserve_cribwise_usage",
      "reset_cribwise_housing_profile",
      "save_cribwise_property_status_draft",
      "prepare_cribwise_pulse_media",
      "confirm_cribwise_pulse_media_upload",
      "list_cribwise_property_statuses",
      "manage_cribwise_property_status",
      "report_cribwise_property_status",
      "moderate_cribwise_property_status",
      "cribwise_publish_property_status",
      "complete_cribwise_pulse_media",
      "fail_cribwise_pulse_media",
      "complete_cribwise_property_status_processing",
      "save_cribwise_housing_intent",
      "list_cribwise_housing_intents",
      "mark_cribwise_pulse_seen",
      "save_cribwise_pulse_feedback",
      "cribwise_pulse_discovery",
      "save_cribwise_property_event",
      "save_cribwise_library_item",
      "remove_cribwise_library_item",
      "share_cribwise_group_property",
      "cribwise_property_consistency",
      "cribwise_property_events",
      "cribwise_demand_intelligence",
      "cribwise_professional_analytics_report",
      "cribwise_background_health",
      "cribwise_operational_readiness",
      "cribwise_housing_intent",
      "version_cribwise_housing_intent",
      "cribwise_withdraw_property_status",
      "cribwise_expire_property_statuses",
      "version_cribwise_property_status",
      "save_cribwise_property_watch",
      "cribwise_property_watch",
      "cribwise_unwatch_property",
      "version_cribwise_property_watch",
      "aggregate_cribwise_professional_analytics",
      "cribwise_record_professional_analytics_event",
      "cribwise_professional_analytics",
      "cribwise_outbox_claim",
      "cribwise_outbox_settle",
      "cribwise_apply_phase09_retention",
      "enqueue_cribwise_outbox",
      "capture_cribwise_operational_snapshot",
      "revoke_cribwise_business_sponsorship",
      "revoke_cribwise_employee_invitation",
      "revoke_cribwise_entitlement",
      "revoke_cribwise_group_invite",
      "revoke_cribwise_notification_device",
      "set_cribwise_ai_conversation_expiry",
      "set_cribwise_housing_profile_default",
      "set_cribwise_monitor_profile_subscription",
      "set_cribwise_monitor_subscription",
      "set_cribwise_business_member",
      "set_cribwise_business_workplace_active",
      "set_cribwise_notification_preferences",
      "set_cribwise_organization_member",
      "set_cribwise_relocation_programme_status",
      "set_cribwise_tenancy_document_expiry",
      "snapshot_cribwise_housing_profile",
      "my_cribwise_relocations",
      "cribwise_shift_occurrence",
      "cribwise_progress",
      "cribwise_relocation_dashboard",
      "cribwise_relocation_report",
      "cribwise_pilot_feedback",
      "cribwise_pilot_offer",
      "sponsor_cribwise_business_entitlement",
      "unsubscribe_cribwise_email",
      "update_cribwise_business_profile",
      "version_cribwise_housing_profile",
    ].sort());
    for (const r of rows) {
      const review = r.proname === "cribwise_review_duplicate";
      const passport = r.proname === "cribwise_passport";
      const profileVersionTrigger = r.proname === "version_cribwise_housing_profile";
      const profileSnapshotTrigger = r.proname === "snapshot_cribwise_housing_profile";
      const profileReset = r.proname === "reset_cribwise_housing_profile";
      const accountWorker = r.proname === "process_cribwise_account_deletions";
      const cleanupWorker = [
        "claim_cribwise_contributor_cleanup",
        "fail_cribwise_contributor_cleanup",
        "finalize_cribwise_contributor_cleanup",
      ].includes(r.proname);
      const cleanupInternal = [
        "cribwise_admin_contributor_verification_v105",
        "cribwise_cleanup_assert_storage",
        "cribwise_cleanup_path_absent",
        "cribwise_cleanup_path_safe",
      ].includes(r.proname);
      const cleanupTrigger = r.proname === "cribwise_guard_cleanup_deletion_request";
      const aiPurge = r.proname === "purge_cribwise_ai_data";
      const phase09Worker = [
        "cribwise_expire_property_statuses",
        "cribwise_outbox_claim",
        "cribwise_outbox_settle",
        "cribwise_apply_phase09_retention",
        "enqueue_cribwise_outbox",
        "complete_cribwise_pulse_media",
        "fail_cribwise_pulse_media",
        "complete_cribwise_property_status_processing",
        "capture_cribwise_operational_snapshot",
      ].includes(r.proname);
      const phase09Trigger = [
        "version_cribwise_housing_intent",
        "version_cribwise_property_status",
        "aggregate_cribwise_professional_analytics",
        "version_cribwise_property_watch",
      ].includes(r.proname);
      const commercialOperator = [
        "verify_cribwise_store_access",
        "record_cribwise_partner_event",
        "purge_cribwise_partner_data",
        "admit_cribwise_sandbox",
        "record_cribwise_api_health",
        "begin_cribwise_product_request",
        "begin_cribwise_api_request",
        "finish_cribwise_api_request",
        "apply_cribwise_payment_webhook",
        "configure_cribwise_organization",
        "configure_cribwise_price",
        "configure_cribwise_product",
        "configure_cribwise_product_capability",
        "configure_cribwise_usage_policy",
        "grant_cribwise_promotion",
        "revoke_cribwise_entitlement",
        "set_cribwise_organization_member",
      ].includes(r.proname);
      const commercialCatalogue = r.proname === "list_cribwise_commercial_catalog";
      const notificationWorker = ["complete_cribwise_notification_email",
        "prepare_cribwise_notification_email"].includes(r.proname);
      const aiRetentionTrigger = ["set_cribwise_ai_conversation_expiry",
        "set_cribwise_tenancy_document_expiry"].includes(r.proname);
      const phase09SecurityDefinerTrigger = r.proname === "aggregate_cribwise_professional_analytics";
      assert.equal(r.prosecdef, profileSnapshotTrigger || phase09SecurityDefinerTrigger ||
        (!review && !passport && !profileVersionTrigger && !cleanupTrigger && !phase09Trigger));
      assert.deepEqual(r.proconfig, ['search_path=""']);
      assert.equal(r.anon_exec, passport || r.proname === "cribwise_area_guides" || commercialCatalogue || r.proname === "cribwise_community_read" ||
        r.proname === "cribwise_verified_listing_ids" ||
        r.proname === "unsubscribe_cribwise_email" ||
        r.proname === "cribwise_pulse_discovery" ||
        r.proname === "cribwise_property_consistency" ||
        r.proname === "cribwise_property_events", r.proname);
      assert.equal(r.user_exec,
        !review && r.proname !== "add_cribwise_group_owner" &&
        r.proname !== "version_cribwise_housing_profile" && !profileSnapshotTrigger &&
        !accountWorker && !cleanupWorker && !cleanupInternal && !cleanupTrigger &&
        !aiPurge && !aiRetentionTrigger && !notificationWorker &&
        !commercialOperator && !phase09Worker && !phase09Trigger,
        r.proname);
      if (profileReset) assert.equal(r.user_exec, true);
      assert.ok(!["anon", "authenticated"].includes(r.owner));
    }
    for (const role of ["anon", "authenticated"]) {
      await count(admin, "select 1 where has_schema_privilege($1,'private','CREATE')", 0, [role]);
    }
  });

  await t.test(
    "anonymous clients cannot read or mutate any private table or call user RPCs",
    async () => {
      for (const [table, field] of Object.entries({
        groups: "name",
        group_members: "role",
        group_invites: "token",
        group_comparisons: "title",
        library: "payload",
      })) {
        for (const query of [
          `select * from cribwise_${table}`,
          `insert into cribwise_${table} default values`,
          `update cribwise_${table} set ${field}=${field}`,
          `delete from cribwise_${table}`,
        ])
          await denied(anon, query);
      }
      await denied(anon, invite, [group]);
      await denied(anon, accept, [randomUUID()]);
      await denied(anon, remove, [group, b]);
    },
  );

  await t.test("only published listings are visible and clients have no catalogue writes", async () => {
    for (const client of [anon, owner, outsider]) {
      assert.deepEqual(
        (await client.query("select name from cribwise_listings order by priority desc")).rows.map(
          (r) => r.name,
        ),
        ["Oak House", "The Mill"],
      );
      await count(client, "select * from cribwise_listings where not published", 0);
      await denied(client, "insert into cribwise_listings default values");
      await denied(client, "update cribwise_listings set published=true");
      await denied(client, "delete from cribwise_listings");
    }
    await count(admin, "select * from cribwise_listings where not published", 1);
  });

  await t.test("Phase 09G Pulse and intent boundaries prevent public mutation and private leakage", async () => {
    await denied(anon, "update cribwise_property_status_feed set caption='forged'");
    await denied(anon, "delete from cribwise_property_status_feed");

    const anonymousDiscovery = await anon.query(
      "select cribwise_pulse_discovery($1,$2,$3,$4,$5) as result",
      [null, "for-you", null, 12, []],
    );
    const result = anonymousDiscovery.rows[0].result;
    assert.equal(Array.isArray(result.items), true);
    assert.equal(result.items.some((item) => JSON.stringify(item).includes("budget")), false);

    await denied(owner, "insert into cribwise_property_events(listing_id,kind,provenance,source,observed_at,payload,idempotency_key) values($1,'listing','external','forged',clock_timestamp(),'{}'::jsonb,$2)",
      ["10100000-0000-4000-8000-000000000001", randomUUID()]);
  });

  await t.test("Phase 10 queue restart and contention", () => validateQueue(admin, connect));
  await t.test("Phase 09A housing intentions, watches and analytics enforce account isolation", async () => {
    const intentId = randomUUID();
    const intentKey = randomUUID();
    const intent = await owner.query(
      "select save_cribwise_housing_intent($1,$2,$3,$4) as result",
      [intentId, null, intentKey, {
        name: "Manchester rent",
        state: "active",
        step: 5,
        groupId: null,
        profileId: null,
        goal: "Rent",
        urgency: "Soon",
        moveIn: "",
        reviewDate: "",
        notifications: "Off",
        location: { primary: "Manchester", alternatives: [], radiusMiles: null, destination: "", mode: "", commuteMinutes: null, arrivalBy: "", departureAfter: "", overnight: false },
        budget: { currency: "GBP", rentMinor: 52000, limit: "Strict" },
        requirements: { bedrooms: { value: "2", priority: "Required" } },
      }],
    );
    assert.equal(intent.rows[0].result.name, "Manchester rent");
    const replayedIntent = await owner.query(
      "select save_cribwise_housing_intent($1,$2,$3,$4) as result",
      [intentId, 1, intentKey, {
        name: "Manchester rent",
        state: "active",
        step: 5,
        groupId: null,
        profileId: null,
        goal: "Rent",
        urgency: "Soon",
        moveIn: "",
        reviewDate: "",
        notifications: "Off",
        location: { primary: "Manchester" },
        budget: { currency: "GBP", rentMinor: 52000, limit: "Strict" },
        requirements: { bedrooms: { value: "2", priority: "Required" } },
      }],
    );
    assert.equal(replayedIntent.rows[0].result.id, intentId);
    await count(member, "select * from cribwise_housing_intents where id=$1", 0, [intentId]);
    await count(member, "update cribwise_housing_intents set name='Forged' where id=$1", 0, [intentId]);

    const watchKey = randomUUID();
    const watch = await owner.query(
      "select save_cribwise_property_watch($1,$2,$3,$4) as result",
      ["10100000-0000-4000-8000-000000000001", null, watchKey, {
        categories: ["price", "availability"], frequency: "weekly", muted: false,
      }],
    );
    assert.equal(watch.rows[0].result.listingId, "10100000-0000-4000-8000-000000000001");
    const replayedWatch = await owner.query(
      "select save_cribwise_property_watch($1,$2,$3,$4) as result",
      ["10100000-0000-4000-8000-000000000001", null, watchKey, {
        categories: ["price", "availability"], frequency: "weekly", muted: false,
      }],
    );
    assert.equal(replayedWatch.rows[0].result.listingId, "10100000-0000-4000-8000-000000000001");
    await count(member, "select * from cribwise_property_watches where account_id=$1", 0, [a]);
    await count(member, "update cribwise_property_watches set muted=true where account_id=$1", 0, [a]);

    await admin.query(
      "insert into kw_community.contributor_roles(account,role,verification_status) values($1,'agent','verified') on conflict(account) do update set role='agent',verification_status='verified'",
      [a],
    );
    await admin.query(
      "insert into kw_community.listing_contributor_claims(account,listing_id,status,authority_status) values($1,$2,'verified','verified') on conflict(account,listing_id) do update set status='verified',authority_status='verified'",
      [a, "10100000-0000-4000-8000-000000000001"],
    );
    const pulseId = randomUUID();
    const pulseKey = randomUUID();
    await owner.query("select save_cribwise_property_status_draft($1,$2) as id", [{
      id: pulseId,
      listingId: "10100000-0000-4000-8000-000000000001",
      propertyId: null,
      category: "Property walkthrough",
      detail: "Kitchen and living room",
      caption: "A refreshed kitchen and living room are ready for a viewing.",
      tags: "Kitchen",
      schedule: "",
      until: "",
      copyOf: null,
      media: [],
      cover: null,
    }, randomUUID()]);
    const processor = await connect();
    await processor.query("set role kw_backend_worker");
    const mediaId = randomUUID();
    const prepare = (client, mime, size) => client.query(
      "select prepare_cribwise_pulse_media($1,$2,'photo','Kitchen','',$3,$4,1,50,50,true,p_is_cover=>true)",
      [pulseId,mediaId,mime,size]);
    await assert.rejects(prepare(member,"image/jpeg",1024), /unavailable/);
    await assert.rejects(prepare(owner,"video/mp4",1024), /Unsupported/);
    await assert.rejects(prepare(owner,"image/jpeg",67108865), /Invalid/);
    const prepared = await prepare(owner,"image/jpeg",1024);
    const objectKey = [a,pulseId,mediaId].join("/") + ".jpg";
    assert.equal(prepared.rows[0].prepare_cribwise_pulse_media.objectKey,objectKey);
    const confirm = hash => owner.query(
      "select confirm_cribwise_pulse_media_upload($1,$2,$3,'image/jpeg',1024)", [pulseId,mediaId,hash]);
    await assert.rejects(confirm("bad"), /Invalid/);
    await confirm("a".repeat(64));
    await assert.rejects(confirm("a".repeat(64)), /unavailable/);
    const media = await processor.query("select * from private.cribwise_outbox_claim(array['property_status_media'],1)");
    assert.equal(media.rows[0].payload.mediaId, mediaId);
    assert.equal(media.rows[0].payload.objectKey,objectKey);
    await processor.query(
      "select private.complete_cribwise_pulse_media($1,$2,$3,'image/jpeg',1024,null,'fixture.jpg','thumb.jpg')",
      [pulseId,mediaId,"a".repeat(64)]);
    await processor.query("select private.cribwise_outbox_settle($1,$2,'success')",
      [media.rows[0].id,media.rows[0].lease_token]);
    const published = await owner.query(
      "select cribwise_publish_property_status($1,$2) as id",
      [{
        id: pulseId,
        listingId: "10100000-0000-4000-8000-000000000001",
        propertyId: null,
        category: "Property walkthrough",
        detail: "Kitchen and living room",
        caption: "A refreshed kitchen and living room are ready for a viewing.",
        tags: "Kitchen",
        schedule: "",
        until: "",
        copyOf: null,
        media: [{ id: "fixture", kind: "photo", alt: "Example kitchen", overlay: "", zoom: 1, x: 50, y: 50 }],
        cover: "fixture",
      }, pulseKey],
    );
    assert.equal(published.rows[0].id, pulseId);
    await assert.rejects(confirm("a".repeat(64)), /unavailable/);
    await validatePulse({admin,member,processor,pulseId,publisher:a,tenant:b});
    const discover = async () => (await member.query(
      "select cribwise_pulse_discovery(null,'for-you',null,12,'{}') as result"
    )).rows[0].result.items;
    assert.ok(JSON.stringify(await discover()).includes(pulseId));
    const replayedPulse = await owner.query(
      "select cribwise_publish_property_status($1,$2) as id",
      [{
        id: pulseId,
        listingId: "10100000-0000-4000-8000-000000000001",
        propertyId: null,
        category: "Property walkthrough",
        detail: "Kitchen and living room",
        caption: "A refreshed kitchen and living room are ready for a viewing.",
        tags: "Kitchen",
        schedule: "",
        until: "",
        copyOf: null,
        media: [{ id: "fixture", kind: "photo", alt: "Example kitchen", overlay: "", zoom: 1, x: 50, y: 50 }],
        cover: "fixture",
      }, pulseKey],
    );
    assert.equal(replayedPulse.rows[0].id, pulseId);
    await admin.query("update kw_community.contributor_roles set verification_status='revoked' where account=$1", [a]);
    assert.ok(!JSON.stringify(await discover()).includes(pulseId));
    await assert.rejects(owner.query(
      "select cribwise_publish_property_status($1,$2)",
      [{
        id: randomUUID(),
        listingId: "10100000-0000-4000-8000-000000000001",
        propertyId: null,
        category: "General update",
        detail: "Revoked publisher",
        caption: "This publication must be denied.",
        tags: "",
        schedule: "",
        until: "",
        copyOf: null,
        media: [{ id: "fixture", kind: "photo", alt: "Example", overlay: "", zoom: 1, x: 50, y: 50 }],
        cover: "fixture",
      }, randomUUID()],
    ), { code: "P0001" });
    await count(admin, "select * from cribwise_property_statuses where id=$1", 1, [pulseId]);
    await count(outsider, "select * from cribwise_property_watches where account_id=$1", 0, [a]);

    const eventId = randomUUID();
    const analytics = await owner.query(
      "select cribwise_record_professional_analytics_event($1) as id",
      [{
        version: 1,
        id: eventId,
        name: "save",
        listingId: "10100000-0000-4000-8000-000000000001",
        propertyId: null,
        statusId: pulseId,
        occurredAt: new Date().toISOString(),
        dedupeKey: "save:" + pulseId,
      }],
    );
    assert.equal(analytics.rows[0].id, eventId);
    const replayedAnalytics = await owner.query(
      "select cribwise_record_professional_analytics_event($1) as id",
      [{
        version: 1,
        id: randomUUID(),
        name: "save",
        listingId: "10100000-0000-4000-8000-000000000001",
        propertyId: null,
        statusId: pulseId,
        occurredAt: new Date().toISOString(),
        dedupeKey: "save:" + pulseId,
      }],
    );
    assert.equal(replayedAnalytics.rows[0].id, eventId);
    await count(member, "select * from cribwise_professional_analytics_daily where account_id=$1", 0, [a]);
  });

  const personal = "insert into cribwise_library(user_id,kind,item_id,payload) values($1,$2,'mine',$3)";
  await t.test("personal CRUD across all kinds and no forged ownership or reassignment", async () => {
    for (const [client, id] of [
      [owner, a],
      [member, b],
    ]) {
      for (const kind of ["house", "example", "tray", "comparison"]) {
        await client.query(personal, [id, kind, { id: "mine", options: [{}, {}] }]);
      }
      await count(client, "select * from cribwise_library", 4);
      await count(client, "update cribwise_library set updated_at=now()", 4);
    }
    await denied(outsider, personal, [a, "house", {}]);
    await denied(owner, "update cribwise_library set user_id=$1", [c]);
    await count(member, "select * from cribwise_library where user_id=$1", 0, [a]);
    await count(member, "update cribwise_library set updated_at=now() where user_id=$1", 0, [a]);
    await count(member, "delete from cribwise_library where user_id=$1", 0, [a]);
    await count(owner, "delete from cribwise_library where kind='tray'", 1);
    await count(admin, "select * from cribwise_library", 7);
  });

  await t.test(
    "owner membership trigger, metadata cannot confer authority, direct roster and token writes denied",
    async () => {
      assert.deepEqual((await owner.query("select user_id,role from cribwise_group_members")).rows, [
        { user_id: a, role: "owner" },
      ]);
      await denied(outsider, insertGroup, [other, a]);
      await count(outsider, insertGroup + " returning id", 1, [other, c]);
      await count(outsider, "select * from cribwise_groups where id=$1", 0, [group]);
      for (const client of [owner, member, outsider]) {
        for (const query of [
          "update cribwise_groups set name='Changed'",
          "delete from cribwise_groups",
          "insert into cribwise_group_members default values",
          "update cribwise_group_members set role='owner'",
          "delete from cribwise_group_members",
          "select * from cribwise_group_invites",
          "insert into cribwise_group_invites default values",
          "update cribwise_group_invites set accepted_at=null",
          "delete from cribwise_group_invites",
        ])
          await denied(client, query);
      }
      await assert.rejects(outsider.query(invite, [group]), {
        code: "P0001",
        message: /Only the group owner/,
      });
    },
  );

  let redeemed;
  const issue = async () => (await owner.query(invite, [group])).rows[0].token;
  await t.test("seven day expiry, unknown tokens, acceptance and replay", async () => {
    const expired = await issue();
    await count(
      admin,
      "select 1 from cribwise_group_invites where token=$1 and expires_at-created_at=interval '7 days'",
      1,
      [expired],
    );
    await admin.query(
      "update cribwise_group_invites set expires_at=now()-interval '1 second' where token=$1",
      [expired],
    );
    for (const token of [expired, randomUUID()])
      await assert.rejects(member.query(accept, [token]), unavailable);
    await count(member, "select * from cribwise_group_members", 0);
    const token = await issue();
    redeemed = token;
    assert.equal((await member.query(accept, [token])).rows[0].joined, group);
    for (const client of [member, outsider])
      await assert.rejects(client.query(accept, [token]), unavailable);
    await count(member, "select * from cribwise_groups", 1);
    await count(member, "select * from cribwise_group_members", 2);
    await denied(member, "update cribwise_group_members set role='owner' where user_id=$1", [b]);
    await denied(member, "select * from cribwise_group_invites");
    await denied(member, "delete from cribwise_groups where id=$1", [group]);
    await assert.rejects(member.query(invite, [group]), {
      code: "P0001",
      message: /Only the group owner/,
    });
    await assert.rejects(member.query(remove, [group, a]), {
      code: "P0001",
      message: /Only the group owner/,
    });
    await owner.query(remove, [group, a]);
    await count(owner, "select * from cribwise_group_members where role='owner'", 1);
  });

  const pair = (client, id) => client.query(share, [group, id]).then((r) => r.rows[0].id);
  const edit = "update cribwise_group_comparisons set title='Edited pair' where id=$1";
  const erase = "delete from cribwise_group_comparisons where id=$1";
  async function excluded(client, id) {
    for (const table of ["groups", "group_members", "group_comparisons"]) {
      await count(
        client,
        `select * from cribwise_${table} where ${table === "groups" ? "id" : "group_id"}=$1`,
        0,
        [group],
      );
    }
    await denied(client, share, [group, id]);
    await count(client, "update cribwise_group_comparisons set title='Forbidden' where group_id=$1", 0, [
      group,
    ]);
    await count(client, "delete from cribwise_group_comparisons where group_id=$1", 0, [group]);
  }
  await t.test(
    "members see shared pairs, only current creators write, personal copies stay separate",
    async () => {
      const first = await pair(owner, a);
      const second = await pair(member, b);
      await count(member, "select * from cribwise_group_comparisons", 2);
      await count(owner, "select * from cribwise_group_comparisons", 2);
      await excluded(outsider, c);
      await denied(member, share, [group, a]);
      await denied(member, "update cribwise_group_comparisons set creator_id=$1 where id=$2", [
        a,
        second,
      ]);
      await denied(member, "update cribwise_group_comparisons set group_id=$1 where id=$2", [
        other,
        second,
      ]);
      for (const [client, own, foreign] of [
        [owner, first, second],
        [member, second, first],
      ]) {
        await count(client, edit, 1, [own]);
        await count(client, edit, 0, [foreign]);
        await count(client, erase, 0, [foreign]);
      }
      await count(owner, "delete from cribwise_library where kind='comparison'", 1);
      await count(member, "select * from cribwise_group_comparisons where id=$1", 1, [first]);
      await count(owner, erase, 1, [first]);
      await count(member, erase, 1, [await pair(member, b)]);
      await count(member, "select * from cribwise_library where user_id=$1", 0, [a]);
    },
  );

  await t.test(
    "removal revokes future access on the same connection including the creator's own copy",
    async () => {
      await owner.query(remove, [group, b]);
      await assert.rejects(member.query(accept, [redeemed]), unavailable);
      await excluded(member, b);
      await count(owner, "select * from cribwise_group_comparisons where creator_id=$1", 1, [b]);
      await count(member, "select * from cribwise_library", 4);
    },
  );

  await t.test("rolled-back acceptance restores token and removes uncommitted membership", async () => {
    const token = await issue();
    await racer.query("begin");
    try {
      assert.equal((await racer.query(accept, [token])).rows[0].joined, group);
      await count(racer, "select * from cribwise_groups where id=$1", 1, [group]);
      await count(owner, "select * from cribwise_group_members where user_id=$1", 0, [d]);
    } finally {
      await racer.query("rollback");
    }
    await excluded(racer, d);
    await count(
      admin,
      "select * from cribwise_group_invites where token=$1 and accepted_at is null",
      1,
      [token],
    );
  });

  await t.test(
    "overlapping token redemption waits on the winning transaction and fails after commit",
    async () => {
      const token = await issue();
      await outsider.query("begin");
      let pending,
        committed = false;
      try {
        assert.equal((await outsider.query(accept, [token])).rows[0].joined, group);
        pending = assert.rejects(racer.query(accept, [token]), unavailable);
        let blocked = false;
        for (let i = 0; i < 100 && !blocked; i++) {
          blocked = (
            await admin.query("select $1::int=any(pg_blocking_pids($2::int)) as waiting", [
              outsider.processID,
              racer.processID,
            ])
          ).rows[0].waiting;
          if (!blocked) await sleep(10);
        }
        assert.ok(blocked, "second session must overlap the first");
        await outsider.query("commit");
        committed = true;
      } finally {
        if (!committed) await outsider.query("rollback");
        if (pending) await pending;
      }
      await count(
        admin,
        "select * from cribwise_group_members where group_id=$1 and user_id=any($2::uuid[])",
        1,
        [group, [c, d]],
      );
      await excluded(racer, d);
    },
  );

  await t.test("two-account private group staging: revoke, leave, remove and delete", async () => {
    const stagingLeave = randomUUID();
    const stagingRemove = randomUUID();
    const stagingDelete = randomUUID();
    await owner.query(insertGroup, [stagingLeave, a]);
    await owner.query(insertGroup, [stagingRemove, a]);
    await owner.query(insertGroup, [stagingDelete, a]);

    const revoked = (await owner.query(invite, [stagingLeave])).rows[0].token;
    await owner.query("select revoke_cribwise_group_invite($1,$2)", [stagingLeave, revoked]);
    await assert.rejects(member.query(accept, [revoked]), unavailable);

    const leaveToken = (await owner.query(invite, [stagingLeave])).rows[0].token;
    await member.query(accept, [leaveToken]);
    const leavePair = (await member.query(share, [stagingLeave, b])).rows[0].id;
    await count(owner, "select * from cribwise_group_comparisons where id=$1", 1, [leavePair]);
    await count(member, "select * from cribwise_group_comparisons where id=$1", 1, [leavePair]);
    await member.query("select leave_cribwise_group($1)", [stagingLeave]);
    await count(member, "select * from cribwise_group_comparisons where group_id=$1", 0, [stagingLeave]);
    await assert.rejects(member.query(accept, [leaveToken]), unavailable);

    const removeToken = (await owner.query(invite, [stagingRemove])).rows[0].token;
    await member.query(accept, [removeToken]);
    const removePair = (await owner.query(share, [stagingRemove, a])).rows[0].id;
    await count(member, "select * from cribwise_group_comparisons where id=$1", 1, [removePair]);
    await owner.query(remove, [stagingRemove, b]);
    await count(member, "select * from cribwise_group_comparisons where group_id=$1", 0, [stagingRemove]);
    await count(member, "update cribwise_group_comparisons set title='Forbidden' where id=$1", 0, [removePair]);

    const deleteToken = (await owner.query(invite, [stagingDelete])).rows[0].token;
    await member.query(accept, [deleteToken]);
    await owner.query("select delete_cribwise_group($1)", [stagingDelete]);
    await count(owner, "select * from cribwise_groups where id=$1", 0, [stagingDelete]);
    await count(member, "select * from cribwise_group_members where group_id=$1", 0, [stagingDelete]);
    await owner.query("select delete_cribwise_group($1)", [stagingLeave]);
    await owner.query("select delete_cribwise_group($1)", [stagingRemove]);
  });

  await t.test("household preferences, decisions and allocations respect opt-in and membership RLS", async () => {
    const household = randomUUID();
    await owner.query(insertGroup, [household, a]);
    const token = (await owner.query(invite, [household])).rows[0].token;
    await member.query(accept, [token]);
    await owner.query(`insert into cribwise_group_profiles(group_id,household_type)
      values($1,'couple')`, [household]);
    await count(member, "select * from cribwise_group_profiles where group_id=$1", 1, [household]);
    await count(outsider, "select * from cribwise_group_profiles where group_id=$1", 0, [household]);
    await count(member, `update cribwise_group_profiles set household_type='family'
      where group_id=$1 returning group_id`, 0, [household]);
    await denied(member, `insert into cribwise_group_profiles(group_id,household_type)
      values($1,'family')`, [household]);
    const privatePreference = `insert into cribwise_group_member_preferences(
      group_id,user_id,share_preferences,hard_constraints,weighted_preferences,affordability_status
    ) values($1,$2,false,'[{"field":"weekly_rent","operator":"at_most","value":100}]',
      '[{"field":"area","weight":3}]',null)`;
    await owner.query(privatePreference, [household, a]);
    await count(owner, "select * from cribwise_group_member_preferences where group_id=$1", 1, [household]);
    await count(member, "select * from cribwise_group_member_preferences where group_id=$1", 0, [household]);
    await denied(member, privatePreference, [household, a]);
    await owner.query(`insert into cribwise_group_private_inputs(group_id,user_id,weekly_limit_minor,destinations)
      values($1,$2,50000,'[{"label":"Private destination"}]')`, [household, a]);
    await count(member, "select * from cribwise_group_private_inputs where group_id=$1", 0, [household]);
    await count(outsider, "select * from cribwise_group_private_inputs", 0);
    await denied(owner, `insert into cribwise_group_private_inputs(group_id,user_id)
      values($1,$2)`, [household, b]);
    await owner.query(`update cribwise_group_member_preferences set share_preferences=true,
      affordability_status='within' where group_id=$1 and user_id=$2`, [household, a]);
    await owner.query(`update cribwise_group_member_preferences
      set share_budget_for_affordability=true where group_id=$1 and user_id=$2`, [household, a]);
    const aggregate = (await member.query(
      "select get_cribwise_group_budget_totals($1) as totals", [household],
    )).rows[0].totals;
    assert.deepEqual(aggregate.weekly, {
      minorUnits: 50000, contributors: 1, complete: false,
    });
    assert.deepEqual(aggregate.monthly, {
      minorUnits: null, contributors: 0, complete: false,
    });
    await assert.rejects(outsider.query(
      "select get_cribwise_group_budget_totals($1)", [household],
    ), { code: "P0001", message: "Household unavailable" });
    await count(member, "select * from cribwise_group_member_preferences where group_id=$1", 1, [household]);
    await count(outsider, "select * from cribwise_group_member_preferences where group_id=$1", 0, [household]);
    await assert.rejects(owner.query(`update cribwise_group_member_preferences
      set share_preferences=false,affordability_status='within' where group_id=$1 and user_id=$2`,
      [household, a]), { code: "23514" });

    const requirement = (await owner.query(`insert into cribwise_group_requirements(group_id,created_by,requirement)
      values($1,$2,'{"field":"pets_allowed","operator":"equals","value":true}') returning id`, [household, a])).rows[0].id;
    await count(member, "select * from cribwise_group_requirements where group_id=$1", 1, [household]);
    await owner.query(`insert into cribwise_group_requirement_votes(requirement_id,group_id,user_id,agreed)
      values($1,$2,$3,true)`, [requirement, household, a]);
    await member.query(`insert into cribwise_group_requirement_votes(requirement_id,group_id,user_id,agreed)
      values($1,$2,$3,false)`, [requirement, household, b]);
    await count(owner, "select * from cribwise_group_requirement_votes where requirement_id=$1", 2, [requirement]);
    await denied(member, `insert into cribwise_group_requirement_votes(requirement_id,group_id,user_id,agreed)
      values($1,$2,$3,true)`, [requirement, household, a]);

    const comparison = (await owner.query(share, [household, a])).rows[0].id;
    await member.query(`insert into cribwise_group_votes(comparison_id,group_id,user_id,selected_option)
      values($1,$2,$3,'B')`, [comparison, household, b]);
    await count(owner, "select * from cribwise_group_votes where comparison_id=$1", 1, [comparison]);
    const snapshotData = {
      householdDecisionVersion: "household-decision-v2",
      acceptedOption: "B",
      comparison: { optionA: { displayName: "Oak" }, optionB: { displayName: "Mill" } },
      sharedPreferences: [],
      preferenceVersions: [],
      results: [{
        candidateId: "candidate-A",
        collectiveSuitability: "not-a-number",
        meanSuitability: 77,
        minimumSuitability: 50,
        evaluationModel: "average",
        mandatoryStatus: "unknown",
        evidenceCoverage: { covered: 1, relevant: 2, percent: 50, privateNote: "private" },
        memberIds: [a, b],
      }],
      evidenceReferences: [],
      calculationVersions: { householdDecision: "household-decision-v2" },
      privateInputs: { destinations: ["Hidden"] },
    };
    await assert.rejects(owner.query(`insert into cribwise_group_decision_snapshots(
      group_id,comparison_id,created_by,accepted_option,decision_data
    ) values($1,$2,$3,'B',$4)`, [household, comparison, a, JSON.stringify(snapshotData)]),
      { code: "42501" });
    await owner.query(`insert into cribwise_group_votes(comparison_id,group_id,user_id,selected_option)
      values($1,$2,$3,'B')`, [comparison, household, a]);
    const snapshotId = (await owner.query(`insert into cribwise_group_decision_snapshots(
      group_id,comparison_id,created_by,accepted_option,decision_data
    ) values($1,$2,$3,'B',$4) returning id`,
      [household, comparison, a, JSON.stringify(snapshotData)])).rows[0].id;
    await count(member, "select * from cribwise_group_decision_snapshots where id=$1", 1, [snapshotId]);
    await count(outsider, "select * from cribwise_group_decision_snapshots where id=$1", 0, [snapshotId]);
    const storedSnapshot = (await owner.query(
      "select decision_data from cribwise_group_decision_snapshots where id=$1", [snapshotId],
    )).rows[0].decision_data;
    assert.equal(storedSnapshot.comparison.title, "Shared pair");
    assert.equal(storedSnapshot.sharedPreferences.length, 1);
    assert.equal(storedSnapshot.preferenceVersions.length, 1);
    assert.equal(Object.hasOwn(storedSnapshot, "privateInputs"), false);
    assert.equal(storedSnapshot.results[0].collectiveSuitability, null);
    assert.equal(Object.hasOwn(storedSnapshot.results[0], "memberIds"), false);
    assert.equal(Object.hasOwn(storedSnapshot.results[0].evidenceCoverage, "privateNote"), false);
    assert.deepEqual(storedSnapshot.calculationVersions, {
      householdDecision: "household-decision-v2",
      comparisonDecision: "comparison-decision-v1",
      normalisation: "housing-normalisation-v1",
    });
    await denied(owner, "update cribwise_group_decision_snapshots set accepted_option='A' where id=$1",
      [snapshotId]);
    const removableComparison = (await owner.query(share, [household, a])).rows[0].id;
    await owner.query(`insert into cribwise_group_votes(comparison_id,group_id,user_id,selected_option)
      values($1,$2,$3,'A')`, [removableComparison, household, a]);
    await member.query(`insert into cribwise_group_votes(comparison_id,group_id,user_id,selected_option)
      values($1,$2,$3,'A')`, [removableComparison, household, b]);
    const historicalSnapshot = (await owner.query(`insert into cribwise_group_decision_snapshots(
      group_id,comparison_id,created_by,accepted_option,decision_data
    ) values($1,$2,$3,'A',$4) returning id`,
      [household, removableComparison, a, JSON.stringify({
        ...snapshotData,
        acceptedOption: "A",
      })])).rows[0].id;
    await owner.query("delete from cribwise_group_comparisons where id=$1", [removableComparison]);
    const retainedSnapshot = (await owner.query(
      "select comparison_id,decision_data from cribwise_group_decision_snapshots where id=$1",
      [historicalSnapshot],
    )).rows[0];
    assert.equal(retainedSnapshot.comparison_id, null);
    assert.equal(retainedSnapshot.decision_data.acceptedOption, "A");
    const privateOutcome = (await owner.query(`insert into cribwise_group_outcome_feedback(
      group_id,snapshot_id,user_id,affordability,commute_experience,satisfaction,context
    ) values($1,$2,$3,'stretched','worse',3,'Private reflection') returning id`,
      [household, snapshotId, a])).rows[0].id;
    await count(member, "select * from cribwise_group_outcome_feedback where id=$1", 0, [privateOutcome]);
    await owner.query(`update cribwise_group_outcome_feedback set visibility='group_shared'
      where id=$1`, [privateOutcome]);
    await count(member, "select * from cribwise_group_outcome_feedback where id=$1", 1, [privateOutcome]);
    await denied(member, `insert into cribwise_group_outcome_feedback(
      group_id,snapshot_id,user_id,affordability,commute_experience
    ) values($1,$2,$3,'within','as_expected')`, [household, snapshotId, a]);
    const memberOutcome = (await member.query(`insert into cribwise_group_outcome_feedback(
      group_id,snapshot_id,user_id,affordability,commute_experience,satisfaction
    ) values($1,$2,$3,'within','as_expected',5) returning id`,
      [household, snapshotId, b])).rows[0].id;
    await count(owner, "select * from cribwise_group_outcome_feedback where id=$1", 0, [memberOutcome]);
    const allocation = (await owner.query(`insert into cribwise_group_allocations(
      group_id,comparison_id,created_by,plan
    ) values($1,$2,$3,'{"mode":"equal","totalMinor":101,"shares":[{"memberId":"a","amountMinor":51},{"memberId":"b","amountMinor":50}]}')
      returning id`, [household, comparison, a])).rows[0].id;
    await owner.query(`insert into cribwise_group_allocation_votes(allocation_id,group_id,user_id,agreed)
      values($1,$2,$3,true)`, [allocation, household, a]);
    await member.query(`insert into cribwise_group_allocation_votes(allocation_id,group_id,user_id,agreed)
      values($1,$2,$3,true)`, [allocation, household, b]);
    await count(owner, "select * from cribwise_group_allocation_votes where allocation_id=$1", 2, [allocation]);
    await assert.rejects(owner.query(`insert into cribwise_group_votes(comparison_id,group_id,user_id,selected_option)
      values($1,$2,$3,'A')`, [comparison, other, a]), { code: "42501" });

    await owner.query(`insert into cribwise_group_shortlists(group_id,comparison_id,user_id,selected_option)
      values($1,$2,$3,'A')`, [household, comparison, a]);
    await count(member, "select * from cribwise_group_shortlists where comparison_id=$1", 1, [comparison]);
    await denied(member, `insert into cribwise_group_shortlists(group_id,comparison_id,user_id,selected_option)
      values($1,$2,$3,'B')`, [household, comparison, a]);
    const ownerComment = (await owner.query(`insert into cribwise_group_discussions(
      group_id,comparison_id,created_by,body
    ) values($1,$2,$3,'Let us compare the viewing notes.') returning id`,
      [household, comparison, a])).rows[0].id;
    const memberComment = (await member.query(`insert into cribwise_group_discussions(
      group_id,comparison_id,created_by,body
    ) values($1,$2,$3,'I can visit on Saturday.') returning id`,
      [household, comparison, b])).rows[0].id;
    await count(member, "select * from cribwise_group_discussions where comparison_id=$1", 2, [comparison]);
    await count(outsider, "select * from cribwise_group_discussions where comparison_id=$1", 0, [comparison]);
    await assert.rejects(owner.query(`insert into cribwise_group_discussions(group_id,created_by,body)
      values($1,$2,'   ')`, [household, a]), { code: "23514" });

    const viewing = (await owner.query(`insert into cribwise_group_viewings(
      group_id,comparison_id,created_by,starts_at,notes
    ) values($1,$2,$3,now()+interval '3 days','Meet at the property entrance.') returning id`,
      [household, comparison, a])).rows[0].id;
    const reminder = (await owner.query(`insert into cribwise_group_viewing_reminders(
      group_id,viewing_id,user_id,remind_before_minutes,remind_at
    ) values($1,$2,$3,60,now()+interval '3 days' - interval '60 minutes') returning id`,
      [household, viewing, a])).rows[0].id;
    await count(owner, "select * from cribwise_group_viewing_reminders where id=$1", 1, [reminder]);
    await count(member, "select * from cribwise_group_viewing_reminders where id=$1", 0, [reminder]);
    await member.query(`insert into cribwise_group_viewing_responses(viewing_id,group_id,user_id,response)
      values($1,$2,$3,'attending')`, [viewing, household, b]);
    await count(member, "select * from cribwise_group_viewings where id=$1", 1, [viewing]);
    await count(owner, "select * from cribwise_group_viewing_responses where viewing_id=$1", 1, [viewing]);
    await assert.rejects(outsider.query(`insert into cribwise_group_viewing_responses(
      viewing_id,group_id,user_id,response
    ) values($1,$2,$3,'attending')`, [viewing, household, c]), { code: "42501" });
    const privateObservation = (await member.query(`insert into cribwise_group_viewing_observations(
      group_id,viewing_id,created_by,option_side,observation
    ) values($1,$2,$3,'B','Private viewing note') returning id`,
      [household, viewing, b])).rows[0].id;
    await count(owner, "select * from cribwise_group_viewing_observations where id=$1", 0, [privateObservation]);
    const sharedObservation = (await owner.query(`insert into cribwise_group_viewing_observations(
      group_id,viewing_id,created_by,option_side,observation,visibility
    ) values($1,$2,$3,'A','The kitchen needs ventilation','group_shared') returning id`,
      [household, viewing, a])).rows[0].id;
    await count(member, "select * from cribwise_group_viewing_observations where id=$1", 1, [sharedObservation]);
    await denied(member, `insert into cribwise_group_viewing_observations(
      group_id,viewing_id,created_by,option_side,observation
    ) values($1,$2,$3,'A','Forged note')`, [household, viewing, a]);

    await owner.query(remove, [household, b]);
    await count(owner, "select * from cribwise_group_decision_snapshots where id=$1", 1, [snapshotId]);
    await count(member, "select * from cribwise_group_decision_snapshots where id=$1", 0, [snapshotId]);
    await count(owner, "select * from cribwise_group_outcome_feedback where id=$1", 0, [memberOutcome]);
    await assert.rejects(member.query(
      "select get_cribwise_group_budget_totals($1)", [household],
    ), { code: "P0001", message: "Household unavailable" });
    await count(member, "select * from cribwise_group_member_preferences where group_id=$1", 0, [household]);
    await count(member, "select * from cribwise_group_private_inputs where group_id=$1", 0, [household]);
    await count(owner, "select * from cribwise_group_requirement_votes where user_id=$1", 0, [b]);
    await count(owner, "select * from cribwise_group_votes where user_id=$1", 0, [b]);
    await count(owner, "select * from cribwise_group_allocation_votes where user_id=$1", 0, [b]);
    await count(owner, "select * from cribwise_group_discussions where id=$1", 1, [ownerComment]);
    await count(owner, "select * from cribwise_group_discussions where id=$1", 0, [memberComment]);
    await count(owner, "select * from cribwise_group_viewing_responses where viewing_id=$1", 0, [viewing]);
    await count(owner, "select * from cribwise_group_viewing_observations where id=$1", 0, [privateObservation]);
    await owner.query(`delete from cribwise_group_outcome_feedback where id=$1`, [privateOutcome]);
    await owner.query("select delete_cribwise_group($1)", [household]);
  });

  await t.test("assistant conversations and tenancy documents are private, scoped and retained briefly", async () => {
    const household = randomUUID();
    await owner.query(insertGroup, [household, a]);
    const token = (await owner.query(invite, [household])).rows[0].token;
    await member.query(accept, [token]);
    const conversation = (await owner.query(`insert into cribwise_ai_conversations(
      user_id,context_key,messages
    ) values($1,'private-comparison', '[{"role":"user","content":"Compare costs"}]')
      returning id,expires_at`, [a])).rows[0];
    assert.ok(Date.parse(conversation.expires_at) > Date.now() + 29 * 24 * 60 * 60 * 1000);
    await count(owner, "select * from cribwise_ai_conversations where id=$1", 1, [conversation.id]);
    await count(member, "select * from cribwise_ai_conversations where id=$1", 0, [conversation.id]);
    await count(member, `update cribwise_ai_conversations set messages='[]' where id=$1 returning id`,
      0, [conversation.id]);
    const groupConversation = (await member.query(`insert into cribwise_ai_conversations(
      user_id,group_id,context_key,messages
    ) values($1,$2,'group-comparison', '[{"role":"user","content":"Household option"}]')
      returning id`, [b, household])).rows[0].id;
    await count(member, "select * from cribwise_ai_conversations where id=$1", 1, [groupConversation]);
    await count(owner, "select * from cribwise_ai_conversations where id=$1", 0, [groupConversation]);
    await denied(outsider, `insert into cribwise_ai_conversations(user_id,group_id,context_key)
      values($1,$2,'forged-group')`, [c, household]);
    await assert.rejects(owner.query(`insert into cribwise_ai_conversations(user_id,context_key,messages)
      values($1,'oversized',$2::jsonb)`, [
      a, JSON.stringify(Array.from({ length: 21 }, () => ({ role: "user", content: "x" }))),
    ]), { code: "23514" });

    const document = (await owner.query(`insert into cribwise_tenancy_documents(
      user_id,filename,content,clauses
    ) values($1,'agreement.txt','Rent is due on Monday.','[{"paragraph":1,"heading":"Rent","excerpt":"Rent is due on Monday."}]')
      returning id,expires_at`, [a])).rows[0];
    assert.ok(Date.parse(document.expires_at) > Date.now() + 6 * 24 * 60 * 60 * 1000);
    await count(owner, "select * from cribwise_tenancy_documents where id=$1", 1, [document.id]);
    await count(member, "select * from cribwise_tenancy_documents where id=$1", 0, [document.id]);
    await denied(member, `insert into cribwise_tenancy_documents(user_id,filename,content)
      values($1,'forged.txt','private text')`, [a]);
    await count(outsider, "select content from cribwise_tenancy_documents", 0);

    await admin.query("alter table cribwise_ai_conversations disable trigger ai_conversation_expiry");
    await admin.query("update cribwise_ai_conversations set expires_at=now()-interval '1 second' where id=$1",
      [conversation.id]);
    await admin.query("alter table cribwise_ai_conversations enable trigger ai_conversation_expiry");
    await admin.query("update cribwise_tenancy_documents set expires_at=now()-interval '1 second' where id=$1",
      [document.id]);
    await count(owner, "select * from cribwise_ai_conversations where id=$1", 0, [conversation.id]);
    await count(owner, "select * from cribwise_tenancy_documents where id=$1", 0, [document.id]);
    const worker = await connect();
    await worker.query("set role service_role");
    await assert.rejects(owner.query("select private.purge_cribwise_ai_data()"), { code: "42501" });
    const removed = (await worker.query("select private.purge_cribwise_ai_data() as count")).rows[0].count;
    assert.equal(removed, 2);
    await assert.rejects(worker.query("select content from cribwise_tenancy_documents"),
      { code: "42501" });
    await denied(worker, "select * from public.cribwise_ai_conversations");
    await owner.query(remove, [household, b]);
    await count(member, "select * from cribwise_ai_conversations where id=$1", 0, [groupConversation]);
    await owner.query("select delete_cribwise_group($1)", [household]);
    await owner.query("delete from cribwise_tenancy_documents where id=$1", [document.id]);
    await count(owner, "select * from cribwise_ai_conversations where id=$1", 0, [groupConversation]);
  });

  await t.test("account deletion can be cancelled or processed server-side", async () => {
    await admin.query("update auth.users set email=$1 where id=$2", ["delete@example.test", d]);
    await assert.rejects(
      racer.query("select request_cribwise_account_deletion($1)", ["wrong@example.test"]),
      { code: "P0001", message: "Confirmation email does not match" },
    );
    await racer.query("select request_cribwise_account_deletion($1)", ["DELETE@example.test"]);
    await count(admin, "select * from private.cribwise_account_deletion_requests where account=$1", 1, [d]);
    await racer.query("select cancel_cribwise_account_deletion()");
    await count(
      admin,
      "select * from private.cribwise_account_deletion_requests where account=$1 and status='cancelled'",
      1,
      [d],
    );
    await racer.query("select request_cribwise_account_deletion($1)", ["delete@example.test"]);
    await assert.rejects(
      racer.query("select * from private.process_cribwise_account_deletions(10)"),
      { code: "42501" },
    );
    const worker = await connect();
    await worker.query("set role service_role");
    await denied(worker, "select * from private.cribwise_account_deletion_requests");
    assert.deepEqual(await processAccountDeletionBatch(worker, 10), []);
    const ageRequest = () => admin.query(
      "update private.cribwise_account_deletion_requests set requested_at=now()-interval '25 hours' where account=$1", [d],
    );
    await ageRequest();
    await racer.query("select cancel_cribwise_account_deletion()");
    await assert.rejects(racer.query("select cancel_cribwise_account_deletion()"), {
      code: "P0001", message: "No pending deletion request to cancel.",
    });
    assert.deepEqual(await processAccountDeletionBatch(worker, 10), []);
    await racer.query("select request_cribwise_account_deletion($1)", ["delete@example.test"]);
    assert.deepEqual(await processAccountDeletionBatch(worker, 10), []);
    await ageRequest();
    assert.deepEqual(await processAccountDeletionBatch(worker, 10), [d]);
    await count(admin, "select * from auth.users where id=$1", 0, [d]);
    await count(admin, "select * from private.cribwise_account_deletion_requests where account=$1", 0, [d]);
  });

  await t.test("member and owner deletion cascade only through dependent rows", async () => {
    await admin.query("delete from auth.users where id=$1", [b]);
    await count(admin, "select * from cribwise_group_comparisons where creator_id=$1", 0, [b]);
    await count(admin, "select * from cribwise_library where user_id=$1", 0, [b]);
    await count(admin, "select * from cribwise_groups", 2);
    await pair(owner, a);
    await admin.query("delete from auth.users where id=$1", [a]);
    for (const table of ["group_members", "group_comparisons", "group_invites"]) {
      await count(admin, `select * from cribwise_${table} where group_id=$1`, 0, [group]);
    }
    await count(admin, "select * from cribwise_library", 0);
    await count(outsider, "select * from cribwise_groups where id=$1", 1, [other]);
    await count(admin, "select * from cribwise_groups where id=$1", 0, [group]);
    await count(admin, "select * from cribwise_listings", 3);
  });
  await propertyDatabase(t, admin, actor, anon, connect);
  await administration(t,{admin,actor,anon});
});
