begin;
create table private.mobile_viewings (
  account uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  revision integer not null check(revision>0),
  operation uuid not null,
  document jsonb,
  primary key(account,id)
);
alter table private.mobile_viewings enable row level security;
revoke all on private.mobile_viewings from public,anon,authenticated,service_role;

create function public.cribwise_mobile_viewings(p_account uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_account then raise exception 'Forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,
    'operation',operation,'document',document) order by id),'[]'::jsonb)
    from private.mobile_viewings where account=p_account);
end $$;

create function public.save_cribwise_mobile_viewing(p_account uuid,p_id uuid,p_revision integer,p_operation uuid,p_document jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_row private.mobile_viewings;
begin
  if auth.uid() is null or auth.uid() is distinct from p_account then raise exception 'Forbidden'; end if;
  if p_id is null or p_revision is null or p_revision<0 or p_operation is null then raise exception 'Invalid change'; end if;
  if p_document is not null and (
    octet_length(p_document::text)>8192 or jsonb_typeof(p_document)<>'object'
    or not (p_document ?& array['title','notes','checks'])
    or p_document-array['title','notes','checks'] <> '{}'::jsonb
    or jsonb_typeof(p_document->'title')<>'string' or length(trim(p_document->>'title')) not between 1 and 120
    or jsonb_typeof(p_document->'notes')<>'string' or length(p_document->>'notes')>1400
    or jsonb_typeof(p_document->'checks')<>'array' or jsonb_array_length(p_document->'checks')>6
    or not ((p_document->'checks') <@ '["cost","condition","safety","transport","utilities","agreement"]'::jsonb)
  ) then raise exception 'Invalid checklist'; end if;
  perform pg_advisory_xact_lock(2517,hashtext(p_account::text));
  select * into current_row from private.mobile_viewings where account=p_account and id=p_id;
  if found and current_row.operation=p_operation then
    if current_row.document is distinct from p_document then raise exception 'Operation mismatch'; end if;
  elsif coalesce(current_row.revision,0)<>p_revision then
    return jsonb_build_object('conflict',true,'revision',coalesce(current_row.revision,0),
      'document',current_row.document,'operation',current_row.operation,'id',p_id);
  else
    if current_row.id is null and (select count(*) from private.mobile_viewings where account=p_account)>=200
      then raise exception 'Viewing limit'; end if;
    insert into private.mobile_viewings(account,id,revision,operation,document)
      values(p_account,p_id,p_revision+1,p_operation,p_document)
      on conflict(account,id) do update set revision=excluded.revision,
        operation=excluded.operation,document=excluded.document returning * into current_row;
  end if;
  return jsonb_build_object('conflict',false,'id',p_id,'revision',current_row.revision,
    'operation',current_row.operation,'document',current_row.document);
end $$;
revoke all on function public.cribwise_mobile_viewings(uuid),
 public.save_cribwise_mobile_viewing(uuid,uuid,integer,uuid,jsonb) from public,anon,service_role;
grant execute on function public.cribwise_mobile_viewings(uuid),
 public.save_cribwise_mobile_viewing(uuid,uuid,integer,uuid,jsonb) to authenticated;
commit;
