-- Apply with the object publisher installed and legacy uploads drained.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('pyplot-private','pyplot-private',false,262144,array['application/octet-stream']);
-- Even broad site-wide object policies must not grant direct client access.
create policy pyplot_service_objects_only on storage.objects as restrictive
 for all to anon,authenticated using (bucket_id <> 'pyplot-private')
 with check (bucket_id <> 'pyplot-private');

alter table pyplot_workspace_private.activation add column members_enabled boolean not null default false;
alter table pyplot_workspace_private.revisions add column object_backed boolean not null default false;
do $$
begin
 if exists(select 1 from pyplot_workspace_private.revisions where committed_at is null) then
  raise exception 'Finish or discard pending database uploads before Storage cutover';
 end if;
end;
$$;

create function pyplot_workspace_private.allowance(actor uuid, at_time timestamptz)
returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(max(case when g.access_key='administrator' then 536870912
     when g.access_key='premium' and a.members_enabled then 50000000 else 0 end),0)
 from public.user_access_grants g join auth.users u on u.id=g.user_id
 join pyplot_workspace_private.pilot_enrollment p on p.user_id=u.id
 cross join pyplot_workspace_private.activation a
 where a.singleton and a.enabled and u.id=actor and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=at_time)
 and (g.expires_at is null or g.expires_at>at_time) and p.expires_at>at_time;
$$;
revoke all on function pyplot_workspace_private.allowance(uuid,timestamptz) from public,anon,authenticated;
create or replace function pyplot_workspace_private.entitled(owner uuid,checked_at timestamptz default statement_timestamp())
returns boolean language sql stable security definer set search_path='' as $$
 select pyplot_workspace_private.allowance(owner,checked_at)>0;
$$;

-- Preserve legacy metadata, read, history, consent, retry and deletion behavior.
alter function public.pyplot_workspace_cloud(text,jsonb) set schema pyplot_workspace_private;
revoke all on function pyplot_workspace_private.pyplot_workspace_cloud(text,jsonb) from public,anon,authenticated;
create function public.pyplot_workspace_cloud(operation text,input jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 r pyplot_workspace_private.revisions;
 answer jsonb;
 quota bigint;
 current_id uuid;
begin
 if not coalesce((select enabled from pyplot_workspace_private.activation where singleton),false)
  then return '{"status":"disabled"}'; end if;
 if not coalesce(pyplot_workspace_private.authorized(actor),false) then return '{"status":"denied"}'; end if;
 if operation in ('begin','commit') then
  perform pg_advisory_xact_lock(hashtextextended(actor::text,785511));
  quota:=pyplot_workspace_private.allowance(actor,clock_timestamp());
  if quota=0 then return '{"status":"denied"}'; end if;
 end if;
 if operation='delete' then
  -- The owner lock and revision check run before any paths are released.
  answer:=pyplot_workspace_private.pyplot_workspace_cloud(operation,input);
  if answer->>'status'<>'deleted' then return answer; end if;
  -- Include already-pruned history and abandoned uploads awaiting the sweep.
  return answer||jsonb_build_object('paths',coalesce((
   select jsonb_agg(parts.name) from (
    select o.name from storage.objects o
    where o.bucket_id='pyplot-private'
     and starts_with(o.name,actor::text||'/'||(input->>'workspaceId')::uuid::text||'/')
    order by o.name limit 2501
   ) parts
  ),'[]'::jsonb));
 end if;
 if operation='begin' then
  -- Use a subtransaction so a rejected reservation never consumes space.
  begin
   answer:=pyplot_workspace_private.pyplot_workspace_cloud(operation,input);
   if answer->>'status'='staged' then
    if (select sum(total_bytes) from pyplot_workspace_private.revisions where owner_id=actor)>quota then
     raise exception using errcode='P5001';
    end if;
    update pyplot_workspace_private.revisions set object_backed=true
     where owner_id=actor and revision_id=(answer->>'revision')::uuid and committed_at is null;
   end if;
   return answer;
  exception when sqlstate 'P5001' then return '{"status":"limit"}';
  end;
 end if;
 if operation='append' then return '{"status":"denied"}'; end if;
 if operation in ('object-read','validate-read','commit') then
  select * into r from pyplot_workspace_private.revisions
   where owner_id=actor and workspace_id=(input->>'workspaceId')::uuid and revision_id=(input->>'revision')::uuid;
  if not found or (r.committed_at is null and r.created_at<=now()-interval '24 hours') then return '{"status":"not-found"}'; end if;
  if operation='object-read' then
   if r.committed_at is null then return '{"status":"not-found"}'; end if;
   return jsonb_build_object('status','ready','objects',r.object_backed,'stageId',r.stage_id,'bytes',r.total_bytes);
  end if;
  if operation='validate-read' then
   return pyplot_workspace_private.pyplot_workspace_cloud(operation,input)||jsonb_build_object('objects',r.object_backed);
  end if;
  if r.object_backed and r.committed_at is null then
   -- Only the service can attest a complete, immutable, validated archive.
   if not r.restore_validated then return '{"status":"validation-required"}'; end if;
   if (select sum(total_bytes) from pyplot_workspace_private.revisions where owner_id=actor)>quota then return '{"status":"limit"}'; end if;
   select current_revision into current_id from pyplot_workspace_private.workspaces
    where owner_id=actor and workspace_id=r.workspace_id;
   if current_id is distinct from r.parent_revision or exists(
     select 1 from pyplot_workspace_private.deleted where owner_id=actor and workspace_id=r.workspace_id)
    then return '{"status":"conflict"}'; end if;
   if current_id is null and ((select count(*) from pyplot_workspace_private.workspaces where owner_id=actor)>=32
    or (select count(*) from pyplot_workspace_private.workspaces where owner_id=actor)
     +(select count(*) from pyplot_workspace_private.deleted where owner_id=actor)>=1024)
    then return '{"status":"limit"}'; end if;
   update pyplot_workspace_private.revisions set committed_at=clock_timestamp()
    where owner_id=actor and revision_id=r.revision_id returning * into r;
   insert into pyplot_workspace_private.workspaces(owner_id,workspace_id,current_revision)
    values(actor,r.workspace_id,r.revision_id)
    on conflict(owner_id,workspace_id) do update set current_revision=excluded.current_revision;
   delete from pyplot_workspace_private.revisions where owner_id=actor and revision_id in (
    select revision_id from pyplot_workspace_private.revisions
    where owner_id=actor and workspace_id=r.workspace_id and committed_at is not null and revision_id<>r.revision_id
    order by committed_at desc,revision_id offset 2);
   return pyplot_workspace_private.metadata(r)||'{"status":"ready"}'::jsonb;
  end if;
 end if;
 return pyplot_workspace_private.pyplot_workspace_cloud(operation,input);
exception when invalid_text_representation then return '{"status":"invalid"}';
end;
$$;
revoke all on function public.pyplot_workspace_cloud(text,jsonb) from public,anon;
grant execute on function public.pyplot_workspace_cloud(text,jsonb) to authenticated;

-- Only list orphaned immutable paths. Removal goes through the Storage API.
create function public.pyplot_orphan_parts() returns setof text
 language plpgsql security definer set search_path='' as $$
begin
 perform pyplot_workspace_private.cleanup_expired();
 return query select o.name from storage.objects o where o.bucket_id='pyplot-private'
 and o.created_at<now()-interval '5 minutes'
 and not exists(select 1 from pyplot_workspace_private.revisions r where r.object_backed
  and r.owner_id::text=split_part(o.name,'/',1) and r.workspace_id::text=split_part(o.name,'/',2) and r.stage_id::text=split_part(o.name,'/',3))
 order by o.created_at limit 500;
end;
$$;
revoke all on function public.pyplot_orphan_parts() from public,anon,authenticated;
grant execute on function public.pyplot_orphan_parts() to service_role;
commit;
