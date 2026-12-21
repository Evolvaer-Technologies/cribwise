begin;

create index community_assistant_search
  on kw_community.entries using gin(to_tsvector('english',body))
  where state='published' and group_id is null;

create function public.cribwise_assistant_retrieve(p_query jsonb)
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  question text := btrim(p_query->>'question');
  target uuid;
  query_terms tsquery;
  expanded_terms tsquery;
  result jsonb;
begin
  if auth.uid() is null or question is null or length(question) not between 3 and 200 then
    raise exception 'Unavailable';
  end if;
  if p_query ? 'propertyId' then
    if p_query->>'propertyId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Unavailable';
    end if;
    target := (p_query->>'propertyId')::uuid;
  end if;

  query_terms := websearch_to_tsquery('english',question);
  expanded_terms := query_terms;
  if question ~* '(mould|mold|damp|leak|leaking)' then
    expanded_terms := expanded_terms || to_tsquery('english','mould | mold | damp | leak | leaking');
  end if;
  if question ~* '(noise|noisy|quiet|neighbour|neighbor)' then
    expanded_terms := expanded_terms || to_tsquery('english','noise | noisy | quiet | neighbour | neighbor');
  end if;
  if question ~* '(commute|commuting|transport|journey|travel)' then
    expanded_terms := expanded_terms || to_tsquery('english','commute | commuting | transport | journey | travel');
  end if;
  if question ~* '(heating|insulation|energy|cold|warm)' then
    expanded_terms := expanded_terms || to_tsquery('english','heating | insulation | energy | cold | warm');
  end if;
  if question ~* '(expense|cost|bill|rent|payment|afford)' then
    expanded_terms := expanded_terms || to_tsquery('english','expense | expenses | cost | costs | bill | bills | rent | payment | paid');
  end if;
  if numnode(expanded_terms)=0 then return '[]'::jsonb; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,
    'category',r.category,
    'subject',r.subject,
    'value',r.value,
    'unit',r.unit,
    'observationPeriod',r."observationPeriod",
    'relationship',r.relationship,
    'level',r.level,
    'reportedAt',r."reportedAt",
    'limitation',r.limitation
  ) order by r.rank desc,r.id),'[]'::jsonb)
  into result
  from (
    select e.id,
      left(s.payload->>'category',64) as category,
      left(s.payload->>'subject',120) as subject,
      left(s.payload->>'value',120) as value,
      left(s.payload->>'unit',40) as unit,
      left(coalesce(
        s.payload->>'observationPeriod',
        s.payload->>'period',
        s.payload->'expense'->>'billingPeriod'
      ),80) as "observationPeriod",
      left(s.payload->>'sourceRelationship',64) as relationship,
      l.level,
      e.created_at as "reportedAt",
      'Community-reported experience; not independently verified. Confirm the date, scope and current conditions.' as limitation,
      (ts_rank_cd(to_tsvector('english',e.body),query_terms)*2
        + ts_rank_cd(to_tsvector('english',e.body),expanded_terms)) as rank
    from kw_community.entries e
    join kw_community.structured_observations s on s.entry_id=e.id and s.status='eligible'
    join kw_community.visible_links l on l.entry_id=e.id and l.audience='public'
    join kw_community.targets t on t.id=l.property_id and t.visibility='public'
    where e.state='published' and e.group_id is null
      and (target is null or l.canonical_id=target)
      and to_tsvector('english',e.body) @@ expanded_terms
      and exists(
        select from kw_community.processing_permissions p
        where p.entry_id=e.id and p.account=e.author
          and p.purpose='property_intelligence'
          and p.publish_permission and p.intelligence_permission
          and p.withdrawn_at is null
      )
    order by rank desc,e.created_at desc,e.id
    limit 12
  ) r;
  return result;
end
$$;

revoke all on function public.cribwise_assistant_retrieve(jsonb) from public,anon,authenticated;
grant execute on function public.cribwise_assistant_retrieve(jsonb) to authenticated;

commit;
