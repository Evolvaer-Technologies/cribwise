begin;
create function public.cribwise_growth(p_action text,p_input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=kw_community.viewer(); person cribwise_growth.participants; token uuid;
 experiment_row cribwise_growth.experiments; bucket integer; variant_name text;
 activity text:=p_input->>'name'; key_id uuid; channel_name text; experiment_opt boolean; available boolean;
begin
 if who is null then raise insufficient_privilege; end if;
 if jsonb_typeof(p_input) is distinct from 'object' or length(p_input::text)>1024 then raise exception 'Invalid request'; end if;
 select enabled into available from cribwise_growth.settings for share;
 -- Serialize initial opt-in and withdrawal as well as duplicate deliveries.
 perform pg_advisory_xact_lock(hashtextextended('growth/'||who::text,0));
 select * into person from cribwise_growth.participants where account=who for update;
 if person.consented<=clock_timestamp()-interval '180 days' or p_action='withdraw' then
   delete from cribwise_growth.participants where account=who;
   person:=null;
 end if;
 if p_action in ('status','withdraw') then
   return jsonb_build_object('enabled',available is true,'analytics',person.subject is not null,
     'experiments',coalesce(person.experiments,false),'channel',person.channel,
     'invite',(select code from cribwise_growth.invites where issuer=person.subject and expires>now()));
 end if;
 if available is not true then raise insufficient_privilege; end if;
 if p_action='consent' then
   channel_name:=p_input->>'channel';
   if p_input-array['policy','analytics','experiments','channel','code']<>'{}' or
     p_input->'policy' is distinct from '1'::jsonb or p_input->'analytics' is distinct from 'true'::jsonb
     or jsonb_typeof(p_input->'experiments') is distinct from 'boolean'
     or channel_name is null or channel_name not in ('direct','search','community','other')
     then raise exception 'Invalid preferences'; end if;
   experiment_opt:=(p_input->>'experiments')::boolean;
   if person.subject is null then
     if p_input ? 'code' then
       delete from cribwise_growth.invites where code=(p_input->>'code')::uuid and expires>clock_timestamp()
         and issuer in (select subject from cribwise_growth.participants where account<>who
           and consented>clock_timestamp()-interval '180 days') returning code into token;
       if token is null then raise exception 'Invitation unavailable'; end if;
       channel_name:='referral';
     end if;
     insert into cribwise_growth.participants(account,experiments,channel) values(who,experiment_opt,channel_name);
   else
     if p_input ? 'code' then raise exception 'Already enrolled'; end if;
     update cribwise_growth.participants set experiments=experiment_opt where account=who;
     if not experiment_opt then delete from cribwise_growth.assignments where subject=person.subject; end if;
   end if;
   return jsonb_build_object('saved',true);
 end if;
 if p_action='feedback' then
   if p_input-array['context','rating','listingIds']<>'{}' or p_input->>'context' is null
     then raise exception 'Invalid feedback'; end if;
   perform cribwise_growth.validate_listings(p_input->'listingIds',p_input->>'context'='comparison');
   insert into cribwise_growth.feedback(account,listing,context,rating)
     values(who,(p_input#>>'{listingIds,0}')::uuid,p_input->>'context',p_input->>'rating')
     on conflict(account,listing,context) do update set rating=excluded.rating,submitted_at=clock_timestamp();
   return jsonb_build_object('submitted',true);
 end if;
 if person.subject is null then raise insufficient_privilege; end if;
 if p_action in ('invite','cancel_invite') then
   delete from cribwise_growth.invites where issuer=person.subject;
   if p_action='invite' then
     insert into cribwise_growth.invites(issuer) values(person.subject) returning code into token;
   end if;
   return jsonb_build_object('code',token);
 end if;
 if p_input->'version' is distinct from '1'::jsonb or p_input->>'origin' is distinct from 'published_listing'
   then raise exception 'Invalid contract'; end if;
 if p_action in ('assign','expose') then
   if not person.experiments or p_input-array['version','origin','listingIds']<>'{}' then raise insufficient_privilege; end if;
   perform cribwise_growth.validate_listings(p_input->'listingIds',true);
   select * into experiment_row from cribwise_growth.experiments where active and starts<=clock_timestamp()
     and ends>clock_timestamp() for share;
   bucket:=mod(hashtextextended('calculator-copy-v1/'||who::text,0) & 9223372036854775807,10000);
   if not found or bucket>=experiment_row.rollout*100 then return '{}'::jsonb; end if;
   if p_action='assign' then
     insert into cribwise_growth.assignments(subject,experiment,variant) values(person.subject,experiment_row.key,
       case when bucket%2=0 then 'control' else 'specific' end) on conflict do nothing;
   else
     update cribwise_growth.assignments set exposed_at=coalesce(exposed_at,clock_timestamp())
       where subject=person.subject and experiment=experiment_row.key;
     if not found then raise exception 'Assignment required'; end if;
   end if;
   select variant into variant_name from cribwise_growth.assignments where subject=person.subject and experiment=experiment_row.key;
   return jsonb_build_object('variant',variant_name);
 end if;
 if p_action is distinct from 'event' or p_input-array['version','origin','listingIds','id','name']<>'{}'
    or activity is null or activity not in ('view','save','compare','chosen','undecided','shortlisted','tool_opened')
    or (p_input->>'id') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
    then raise exception 'Invalid event'; end if;
 key_id:=(p_input->>'id')::uuid;
 perform cribwise_growth.validate_listings(p_input->'listingIds',activity not in ('view','save'));
 if exists(select from cribwise_growth.events where subject=person.subject and event_id=key_id) then
   if exists(select from cribwise_growth.events where subject=person.subject and event_id=key_id and name<>activity)
     then raise exception 'Duplicate conflict'; end if;
   return jsonb_build_object('recorded',false);
 end if;
 if (select count(*) from cribwise_growth.events where subject=person.subject and recorded_at>now()-interval '1 minute')>=30
   then raise exception 'Event limit'; end if;
 insert into cribwise_growth.events(subject,event_id,version,name) values(person.subject,key_id,1,activity);
 return jsonb_build_object('recorded',true);
end $$;
revoke all on function public.cribwise_growth(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_growth(text,jsonb) to authenticated;
commit;
