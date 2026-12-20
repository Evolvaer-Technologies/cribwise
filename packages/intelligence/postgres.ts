import { rightsAllow } from "./providers/registry";
import { createHash } from "node:crypto";
import type {
  EnrichmentRequest,
  EvidenceStore,
  ProviderDefinition,
  Identity,
  Receipt,
} from "./contracts";

// A dedicated, checked-out pg client for one operation. Never pass pool.query across a transaction.
type Client = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};
function sourceRef(p: ProviderDefinition, q: EnrichmentRequest, t: Identity) {
  const stamp = createHash("sha256")
    .update(
      JSON.stringify([
        q.registryId,
        q.addressId,
        t.namespace,
        t.reference,
        t.unit,
        t.country,
        t.precision,
        ...(p.matchAddress ? [t.address] : []),
      ]),
    )
    .digest("hex");
  return JSON.stringify([
    p.id,
    p.version,
    p.refreshSeconds,
    p.licence.attribution,
    p.licence.review,
    stamp,
  ]);
}
export function postgresStore(db: Client): EvidenceStore {
  async function identify(q: EnrichmentRequest, lock = false) {
    const { rows } = await db.query(
      `select i.value as reference,i.namespace,
 case when i.namespace='uprn' and a.country in ('UK','GB','United Kingdom') and a.region in ('England','Wales','GB-ENG','GB-WLS')
 then a.region else a.country end as country,a.precision,
 a.unit_identifier as unit,s.visibility,
 case when lower(i.namespace)='uprn' and nullif(trim(a.postcode),'') is not null and nullif(trim(a.street),'') is not null
 and nullif(trim(concat(a.building_name,a.building_number)),'') is not null
 then concat_ws(' ',a.building_name,a.building_number,a.street,a.postcode) end as address from public.cribwise_properties p
 join public.cribwise_property_scopes s on s.id=p.scope_id
 join public.cribwise_property_identifiers i on i.property_id=p.id
 join public.cribwise_property_addresses a on a.property_id=p.id
 where p.scope_id=$1 and p.id=$2 and p.level=$3 and p.retired_at is null
 and i.id=$4 and i.kind='registry' and i.retired_at is null
 and a.id=$5 and a.country is not null and (a.valid_until is null or a.valid_until>clock_timestamp())
 ${lock ? "for share of p,i,a" : ""}`,
      [q.scopeId, q.target.id, q.target.level, q.registryId, q.addressId],
    );
    const row = rows[0];
    if (!row) return null;
    if (row.address === null) delete row.address;
    return row as Identity;
  }
  async function lookup(
    q: EnrichmentRequest,
    t: Identity,
    providers: ProviderDefinition[],
  ): Promise<Receipt | null> {
    const refs = providers.map((p) => sourceRef(p, q, t));
    const cache = providers.filter((p) => p.licence.cache).map((p) => sourceRef(p, q, t));
    const { rows } = await db.query(
      `select e.id,e.scope_id,e.property_id,e.claim_key,s.source_reference
 from public.cribwise_evidence_records e join public.cribwise_evidence_sources s on s.id=e.source_id
 where e.id=$1 or (e.scope_id=$2 and e.property_id=$3 and e.claim_key=$4 and s.source_reference=any($5::text[])
 and e.target_match='confirmed' and e.normalised->>'status'='known'
 and e.verification not in ('withdrawn','disputed','superseded')
 and e.valid_from<=now() and e.valid_until>now()
 and not exists(select from public.cribwise_evidence_records r where r.id=e.id and r.revision>e.revision)
 and not exists(select from public.cribwise_evidence_links l where l.related_id=e.id
 and l.related_revision=e.revision and l.relation in ('corrects','supersedes')))
 order by (e.id=$1) desc,e.retrieved_at desc limit 1`,
      [q.eventId, q.scopeId, q.target.id, q.attribute, cache],
    );
    const hit = rows[0];
    if (!hit) return null;
    if (
      hit.scope_id !== q.scopeId ||
      hit.property_id !== q.target.id ||
      hit.claim_key !== q.attribute ||
      !refs.includes(String(hit.source_reference))
    )
      throw Error("Event key conflict");
    return { status: hit.id === q.eventId ? "replayed" : "cached", evidenceId: String(hit.id) };
  }
  return {
    identify,
    lookup,
    async ingest({ request: q, identity: t, provider: p, result: r, retrievedAt, validUntil }) {
      if (!rightsAllow(p)) throw Error("Provider rights unavailable");
      await db.query("begin");
      try {
        await db.query("select id from public.cribwise_property_scopes where id=$1 for update", [
          q.scopeId,
        ]);
        const current = await identify(q, true);
        if (
          !current ||
          Object.keys(t).some((k) => current[k as keyof Identity] !== t[k as keyof Identity])
        )
          throw Error("Identity changed");
        if (p.licence.review === "synthetic") {
          const { rows } = await db.query(
            "select to_regclass('pg_temp.kw501_synthetic') is not null as fixture",
          );
          if (!rows[0].fixture) throw Error("Synthetic writes require an isolated fixture");
        }
        const existing = await lookup(q, t, [p]);
        if (existing) {
          await db.query("commit");
          return existing;
        }
        const values = [q.scopeId, q.target.id, q.attribute];
        const { rows: prior } = await db.query(
          `select e.id,e.revision,e.normalised->'value' is distinct from $4::jsonb as differs
 from public.cribwise_evidence_records e
 where e.scope_id=$1 and e.property_id=$2 and e.claim_key=$3 and e.target_match='confirmed'
 and e.normalised->>'status'='known' and e.verification not in ('withdrawn','superseded')
 and (e.valid_from is null or (e.valid_from<=now() and e.valid_until>now()))
 and not exists(select from public.cribwise_evidence_records r where r.id=e.id and r.revision>e.revision)
 and not exists(select from public.cribwise_evidence_links l where l.related_id=e.id and l.related_revision=e.revision
 and l.relation in ('corrects','supersedes')) for share`,
          [...values, JSON.stringify(r.normalised.status === "known" ? r.normalised.value : null)],
        );
        const conflicts = prior.filter((row) => row.differs);
        const {
          rows: [source],
        } = await db.query(
          `insert into public.cribwise_evidence_sources
 (scope_id,visibility,source_type,source_reference,origin) values($1,$2,$3,$4,$5) returning id`,
          [q.scopeId, t.visibility, p.source.type, sourceRef(p, q, t), p.source.origin],
        );
        await db.query(
          `insert into public.cribwise_evidence_records
 (scope_id,property_id,claim_key,id,source_id,original,normalised,observed_at,observation_status,retrieved_at,
 valid_from,valid_until,target_match,verification,processing_version)
 values($1,$2,$3,$4,$5,$6,$7,$8,'known',$9,$9,$10,'confirmed',$11,$12)`,
          [
            ...values,
            q.eventId,
            source.id,
            JSON.stringify(r.original),
            JSON.stringify(r.normalised),
            r.observedAt,
            retrievedAt,
            validUntil,
            conflicts.length ? "disputed" : "unverified",
            p.version,
          ],
        );
        await db.query(
          `insert into public.cribwise_property_observations
 (scope_id,property_id,attribute_key,evidence_id,evidence_revision,observed_at) values($1,$2,$3,$4,1,$5)`,
          [...values, q.eventId, r.observedAt],
        );
        if (conflicts.length)
          await db.query(
            `insert into public.cribwise_evidence_links(scope_id,record_id,revision,relation,related_id,related_revision)
 select $1,$2,1,'conflicts_with',* from unnest($3::uuid[],$4::integer[])`,
            [q.scopeId, q.eventId, conflicts.map((row) => row.id), conflicts.map((row) => row.revision)],
          );
        await db.query(
          `update public.cribwise_derived_intelligence d set invalidated_at=greatest(clock_timestamp(),generated_at)
 where scope_id=$1 and invalidated_at is null and (property_id=$2 or exists(
 select from public.cribwise_insight_evidence ie join public.cribwise_evidence_records e
 on e.id=ie.evidence_id and e.revision=ie.evidence_revision
 where ie.insight_id=d.id and e.property_id=$2 and e.claim_key=$3))`,
          values,
        );
        await db.query("commit");
        return { status: "stored", evidenceId: q.eventId };
      } catch (error) {
        await db.query("rollback");
        throw error;
      }
    },
  };
}
