 -- Pending Phase 1.11 infrastructure. Apply only in a separately approved environment.
 begin;

 create schema pyplot_workspace_private;
 revoke all on schema pyplot_workspace_private from public, anon, authenticated;

 create table pyplot_workspace_private.activation (
   singleton boolean primary key default true check (singleton),
   enabled boolean not null default false
 );
 insert into pyplot_workspace_private.activation default values;

 create table pyplot_workspace_private.revisions (
   owner_id uuid not null references auth.users(id) on delete cascade,
   revision_id uuid not null,
   workspace_id uuid not null,
   parent_revision uuid,
   name text not null check (char_length(name) between 1 and 120),
   format_version smallint not null check (format_version = 1),
  total_bytes integer not null check (total_bytes between 47 and 167772160),
   digest bytea not null check (length(digest)=32),
   created_at timestamptz not null default now(),
   committed_at timestamptz,
   stage_id uuid not null default gen_random_uuid(),
   restore_validated boolean not null default false,
   check (committed_at is null or restore_validated),
   primary key (owner_id, revision_id),
   unique (owner_id, workspace_id, revision_id)
 );
 create index pyplot_revisions_workspace_idx
   on pyplot_workspace_private.revisions(owner_id,workspace_id,committed_at desc);

 create table pyplot_workspace_private.payloads (
   owner_id uuid not null,
   revision_id uuid not null,
   part integer not null check (part between 0 and 639),
   body bytea not null check (length(body) between 1 and 262144),
   digest bytea not null check (length(digest)=32),
   primary key (owner_id,revision_id,part),
   foreign key (owner_id,revision_id) references pyplot_workspace_private.revisions(owner_id,revision_id) on delete cascade
 );

 create table pyplot_workspace_private.workspaces (
   owner_id uuid not null references auth.users(id) on delete cascade,
   workspace_id uuid not null,
   current_revision uuid not null,
   created_at timestamptz not null default now(),
   primary key (owner_id,workspace_id),
   foreign key (owner_id,workspace_id,current_revision)
     references pyplot_workspace_private.revisions(owner_id,workspace_id,revision_id)
     deferrable initially deferred
 );

 create table pyplot_workspace_private.deleted (
   owner_id uuid not null references auth.users(id) on delete cascade,
   workspace_id uuid not null,
   deleted_at timestamptz not null default now(),
   primary key (owner_id,workspace_id)
 );

 alter table pyplot_workspace_private.activation enable row level security;
 alter table pyplot_workspace_private.revisions enable row level security;
 alter table pyplot_workspace_private.payloads enable row level security;
 alter table pyplot_workspace_private.workspaces enable row level security;
 alter table pyplot_workspace_private.deleted enable row level security;
 revoke all on all tables in schema pyplot_workspace_private from public, anon, authenticated;

 -- The PostgreSQL gateway verifies the signed JWT. The server also checks the
 -- role grant and the account on each RPC, including during a multi-part upload.
 create function pyplot_workspace_private.entitled(owner uuid, checked_at timestamptz default statement_timestamp())
 returns boolean language sql stable security definer set search_path='' as $$
   select owner is not null
      and (select enabled from pyplot_workspace_private.activation where singleton)
      and exists(
        select 1 from public.user_access_grants g where g.user_id=owner and g.access_key='administrator'
          and (g.expires_at is null or g.expires_at>checked_at)
      )
      and exists (
       select 1 from auth.users where id=owner and email_confirmed_at is not null
         and (banned_until is null or banned_until<=checked_at)
      );
 $$;
 revoke all on function pyplot_workspace_private.entitled(uuid,timestamptz) from public, anon, authenticated;

 create function pyplot_workspace_private.authorized(owner uuid)
 returns boolean language sql stable security definer set search_path='' as $$
   select owner=(select auth.uid()) and pyplot_workspace_private.entitled(owner);
 $$;
 revoke all on function pyplot_workspace_private.authorized(uuid) from public, anon, authenticated;
 grant execute on function pyplot_workspace_private.authorized(uuid) to authenticated;

 create policy pyplot_workspace_own_read on pyplot_workspace_private.workspaces
   for select to authenticated using (pyplot_workspace_private.authorized(owner_id));
 create policy pyplot_revision_own_read on pyplot_workspace_private.revisions
   for select to authenticated using (committed_at is not null and pyplot_workspace_private.authorized(owner_id));
 create policy pyplot_payload_own_read on pyplot_workspace_private.payloads
   for select to authenticated using (
    pyplot_workspace_private.authorized(owner_id) and exists (
     select 1 from pyplot_workspace_private.revisions r
      where r.owner_id=payloads.owner_id and r.revision_id=payloads.revision_id and r.committed_at is not null
    )
   );

 create function pyplot_workspace_private.metadata(r pyplot_workspace_private.revisions)
 returns jsonb language sql immutable set search_path='' as $$
   select jsonb_build_object('workspaceId',r.workspace_id,'revision',r.revision_id,'parentRevision',r.parent_revision,
    'name',r.name,'formatVersion',r.format_version,'bytes',r.total_bytes,'digest',encode(r.digest,'hex'),
    'updatedAt',r.committed_at);
 $$;
 revoke all on function pyplot_workspace_private.metadata(pyplot_workspace_private.revisions) from public, anon, authenticated;

 -- Maintenance is trusted-service only. Account-context calls can remove only
 -- that same owner's expired stages. Committed history is never cleaned here.
 create function pyplot_workspace_private.cleanup_expired()
 returns integer language plpgsql security invoker set search_path='' as $$
 declare removed integer;
 begin
   delete from pyplot_workspace_private.revisions where committed_at is null and created_at<now()-interval '24 hours';
   get diagnostics removed = row_count;
   delete from pyplot_workspace_private.deleted where deleted_at<now()-interval '30 days';
   return removed;
 end;
 $$;
 revoke all on function pyplot_workspace_private.cleanup_expired() from public, anon, authenticated;

-- The transport digest commits the bytes in order. Also verify the portable
-- container and each frame before publishing. No recipe or content executes.
create function pyplot_workspace_private.valid_payload(r pyplot_workspace_private.revisions)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
 chunk_size constant integer := 262144;
 header_size constant integer := 46;
 first_part bytea;
 part_body bytea;
 manifest_bytes bytea;
 manifest_length bigint;
 document jsonb;
 graph jsonb;
 dataset jsonb;
 mode_value text;
 frame record;
 format_fields text[];
 expected_size integer;
 collected integer;
 copied integer;
 offset_bytes integer;
 loaded_part integer := -1;
 frame_body bytea;
 unit_width integer;
begin
 select p.body into first_part from pyplot_workspace_private.payloads p
  where p.owner_id=r.owner_id and p.revision_id=r.revision_id and p.part=0;
 if first_part is null or length(first_part)<header_size
    or substring(first_part from 1 for 10)<>decode('5059504c4f545753310a','hex') then return false; end if;
 manifest_length := ((get_byte(first_part,10)::bigint*256+get_byte(first_part,11))*256+get_byte(first_part,12))*256+get_byte(first_part,13);
 if manifest_length not between 1 and 25165824 or header_size+manifest_length>r.total_bytes then return false; end if;
 select string_agg(substring(p.body from greatest(0,header_size-p.part*chunk_size)+1
   for least(length(p.body),header_size+manifest_length::integer-p.part*chunk_size)-greatest(0,header_size-p.part*chunk_size)),
   ''::bytea order by p.part) into manifest_bytes
  from pyplot_workspace_private.payloads p
  where p.owner_id=r.owner_id and p.revision_id=r.revision_id and p.part<(header_size+manifest_length+chunk_size-1)/chunk_size;
 if manifest_bytes is null or length(manifest_bytes)<>manifest_length
   or sha256(manifest_bytes)<>substring(first_part from 15 for 32) then return false; end if;
 begin
  document := convert_from(manifest_bytes,'UTF8')::jsonb;
 exception when others then return false;
 end;
 if jsonb_typeof(document)<>'object' then return false; end if;
 if document->'version'='2'::jsonb then
  format_fields := array['version','mode','datasetGraph','configuration','frames','dependencies'];
  mode_value := document->>'mode';
  if jsonb_typeof(document->'dependencies') is distinct from 'array' then return false; end if;
  if jsonb_array_length(document->'dependencies')>96 then return false; end if;
 elsif document->'version'='1'::jsonb then
  format_fields := array['version','kind','datasetGraph','configuration','frames'];
  mode_value := document->>'kind';
 else return false;
 end if;
 if not(document ?& format_fields) or mode_value is null or mode_value not in ('complete','configuration','selected')
  or jsonb_typeof(document->'configuration') is distinct from 'object'
  or jsonb_typeof(document->'frames') is distinct from 'array'
  or exists(select 1 from jsonb_object_keys(document) as k where not(k=any(format_fields))) then return false; end if;
 if jsonb_array_length(document->'frames')>120000 then return false; end if;
 if mode_value='configuration' then
  if document->'datasetGraph' is distinct from 'null'::jsonb or jsonb_array_length(document->'frames')<>0 then return false; end if;
 else
  graph := document->'datasetGraph';
  if jsonb_typeof(graph) is distinct from 'object'
   or not(graph ?& array['datasets','storage','active'])
   or (graph-array['datasets','storage','active'])<>'{}'::jsonb
   or jsonb_typeof(graph->'datasets') is distinct from 'array'
   or jsonb_typeof(graph->'storage') is distinct from 'object'
   or not((graph->'storage') ?& array['columns','stores'])
   or ((graph->'storage')-array['columns','stores'])<>'{}'::jsonb
   or jsonb_typeof(graph->'storage'->'columns') is distinct from 'array'
   or jsonb_typeof(graph->'storage'->'stores') is distinct from 'array'
   or jsonb_typeof(graph->'active') not in ('object','null') then return false; end if;
  for dataset in select value from jsonb_array_elements(graph->'datasets') loop
   if jsonb_typeof(dataset) is distinct from 'object'
    or jsonb_typeof(dataset->'id') is distinct from 'string'
    or jsonb_typeof(dataset->'versions') is distinct from 'array'
    or jsonb_typeof(dataset->'dependencies') is distinct from 'array' then return false; end if;
   if jsonb_array_length(dataset->'versions')=0 then return false; end if;
  end loop;
 end if;

 offset_bytes := header_size+manifest_length::integer;
 for frame in select value descriptor from jsonb_array_elements(document->'frames')
 loop
  if jsonb_typeof(frame.descriptor) is distinct from 'object' then return false; end if;
  if not(frame.descriptor ?& array['kind','size','sha256'])
    or exists(select 1 from jsonb_object_keys(frame.descriptor) as k where k not in ('kind','size','sha256')) then return false; end if;
  unit_width := case frame.descriptor->>'kind' when 'u8' then 1 when 'u32' then 4 when 'f64' then 8 end;
  if unit_width is null or jsonb_typeof(frame.descriptor->'size') is distinct from 'number'
   or coalesce(frame.descriptor->>'size','') !~ '^(0|[1-9][0-9]{0,6})$'
   or coalesce(frame.descriptor->>'sha256','') !~ '^[0-9a-f]{64}$' then return false;
  end if;
  expected_size := (frame.descriptor->>'size')::integer;
  if expected_size>4194304 or expected_size%unit_width<>0 or offset_bytes+expected_size>r.total_bytes then return false; end if;
  collected := 0;
  frame_body := ''::bytea;
  while collected<expected_size loop
   if loaded_part<>offset_bytes/chunk_size then
    loaded_part := offset_bytes/chunk_size;
    select p.body into part_body from pyplot_workspace_private.payloads p
     where p.owner_id=r.owner_id and p.revision_id=r.revision_id and p.part=loaded_part;
   end if;
   copied := least(expected_size-collected,length(part_body)-offset_bytes%chunk_size);
   if copied is null or copied<=0 then return false; end if;
   frame_body := frame_body||substring(part_body from offset_bytes%chunk_size+1 for copied);
   offset_bytes := offset_bytes+copied;
   collected := collected+copied;
  end loop;
  if sha256(frame_body)<>decode(frame.descriptor->>'sha256','hex') then return false; end if;
 end loop;
 return offset_bytes=r.total_bytes;
end;
$$;
revoke all on function pyplot_workspace_private.valid_payload(pyplot_workspace_private.revisions) from public, anon, authenticated;

 create function public.pyplot_workspace_cloud(operation text, input jsonb default '{}'::jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
 declare
  actor uuid := auth.uid();
  allowed text[];
  wid uuid;
  rid uuid;
  expected uuid;
  revision pyplot_workspace_private.revisions;
  current_id uuid;
  part_number integer;
  declared_bytes integer;
  part_bytes integer;
  digest_state bytea;
  chunk_digest bytea;
  chunk_body bytea;
  name_value text;
  part_count integer;
  seen integer;
  workspace_count integer;
  tombstone_count integer;
  packet record;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  chunk_size constant integer := 262144;
  max_total constant integer := 536870912;
 begin
  if not coalesce((select enabled from pyplot_workspace_private.activation where singleton),false) then
   return jsonb_build_object('status','disabled');
  end if;
  if not coalesce(pyplot_workspace_private.authorized(actor),false) then
   return jsonb_build_object('status','denied');
  end if;
  allowed := case operation
   when 'list' then array[]::text[]
   when 'describe' then array['workspaceId','revision']
   when 'read' then array['workspaceId','revision','part']
   when 'begin' then array['workspaceId','revision','expectedRevision','name','bytes','digest','formatVersion','consent']
   when 'append' then array['workspaceId','revision','part','body','digest']
   when 'validate-read' then array['workspaceId','revision']
   when 'commit' then array['workspaceId','revision']
   when 'abort' then array['workspaceId','revision']
   when 'delete' then array['workspaceId','expectedRevision']
   when 'cleanup' then array[]::text[]
  end;
  if allowed is null or input is null or jsonb_typeof(input)<>'object'
   or exists(select 1 from jsonb_object_keys(input) as k where not (k=any(allowed))) then
   return jsonb_build_object('status','invalid');
  end if;
  if operation not in ('list','cleanup') then
   if coalesce(input->>'workspaceId','') !~ uuid_pattern then return jsonb_build_object('status','invalid'); end if;
   wid := (input->>'workspaceId')::uuid;
  end if;
  if operation in ('begin','append','commit','abort','read','validate-read') or (operation='describe' and input->>'revision' is not null) then
   if coalesce(input->>'revision','') !~ uuid_pattern then return jsonb_build_object('status','invalid'); end if;
   rid := (input->>'revision')::uuid;
  end if;
  if operation in ('begin','delete') then
   if not(input ? 'expectedRevision') then return jsonb_build_object('status','invalid'); end if;
   if input->>'expectedRevision' is not null then
    if input->>'expectedRevision' !~ uuid_pattern then return jsonb_build_object('status','invalid'); end if;
    expected := (input->>'expectedRevision')::uuid;
   end if;
  end if;
  if operation in ('append','read') then
   if jsonb_typeof(input->'part') is distinct from 'number' or coalesce(input->>'part','') !~ '^(0|[1-9][0-9]{0,2})$' then
    return jsonb_build_object('status','invalid');
   end if;
   part_number := (input->>'part')::integer;
  end if;
  if operation in ('begin','append','commit','abort','delete','cleanup') then
   perform pg_advisory_xact_lock(hashtextextended(actor::text,785511));
   -- A grant can expire while this authenticated actor waits for the lock.
   if not coalesce(pyplot_workspace_private.entitled(actor,clock_timestamp()),false) then return jsonb_build_object('status','denied'); end if;
   delete from pyplot_workspace_private.revisions q where q.owner_id=actor and q.committed_at is null and q.created_at<now()-interval '24 hours';
   delete from pyplot_workspace_private.deleted q where q.owner_id=actor and q.deleted_at<now()-interval '30 days';
  end if;
  if operation in ('begin','commit') then
   select count(*) into workspace_count from pyplot_workspace_private.workspaces w where w.owner_id=actor;
   select count(*) into tombstone_count from pyplot_workspace_private.deleted d where d.owner_id=actor;
  end if;
  case operation
  when 'cleanup' then return jsonb_build_object('status','cleaned');
  when 'list' then
   return jsonb_build_object('status','ready','workspaces',coalesce((
    select jsonb_agg(pyplot_workspace_private.metadata(r) order by r.committed_at desc,r.workspace_id)
    from pyplot_workspace_private.workspaces w
    join pyplot_workspace_private.revisions r on (r.owner_id,r.workspace_id,r.revision_id)=(w.owner_id,w.workspace_id,w.current_revision)
    where w.owner_id=actor
   ),'[]'::jsonb));
  when 'describe' then
   if rid is null then select w.current_revision into rid from pyplot_workspace_private.workspaces w where w.owner_id=actor and w.workspace_id=wid; end if;
   select * into revision from pyplot_workspace_private.revisions q
    where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid and q.committed_at is not null;
   if not found then return jsonb_build_object('status','not-found'); end if;
   return pyplot_workspace_private.metadata(revision)||jsonb_build_object('status','ready');
  when 'read' then
   select p.body,p.digest into chunk_body,chunk_digest from pyplot_workspace_private.payloads p
    join pyplot_workspace_private.revisions q on (p.owner_id,p.revision_id)=(q.owner_id,q.revision_id)
    where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid and q.committed_at is not null and p.part=part_number;
   if not found then return jsonb_build_object('status','not-found'); end if;
   return jsonb_build_object('status','ready','part',part_number,'body',encode(chunk_body,'hex'),'digest',encode(chunk_digest,'hex'));
  when 'validate-read' then
   select * into revision from pyplot_workspace_private.revisions q
    where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid;
   if not found or (revision.committed_at is null and revision.created_at<now()-interval '24 hours') then
    return jsonb_build_object('status','not-found');
   end if;
   if revision.committed_at is not null then return pyplot_workspace_private.metadata(revision)||jsonb_build_object('status','ready'); end if;
   return jsonb_build_object('status','staged','stageId',revision.stage_id,'digest',encode(revision.digest,'hex'),'bytes',revision.total_bytes);
  when 'begin' then
   if input->'consent' is distinct from 'true'::jsonb then return jsonb_build_object('status','consent-required'); end if;
   name_value := btrim(input->>'name');
   if name_value is null or jsonb_typeof(input->'name')<>'string' or char_length(name_value) not between 1 and 120
    or name_value ~ '[[:cntrl:]]' or input->'formatVersion' is distinct from '1'::jsonb
    or jsonb_typeof(input->'bytes') is distinct from 'number' or coalesce(input->>'bytes','') !~ '^[1-9][0-9]{1,8}$'
    or coalesce(input->>'digest','') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status','invalid');
   end if;
   declared_bytes := (input->>'bytes')::integer;
  if declared_bytes not between 47 and 167772160 then return jsonb_build_object('status','limit'); end if;
   select * into revision from pyplot_workspace_private.revisions q where q.owner_id=actor and q.revision_id=rid;
   if found then
    if revision.workspace_id<>wid or revision.total_bytes<>declared_bytes or revision.parent_revision is distinct from expected
     or revision.name<>name_value or revision.digest<>decode(input->>'digest','hex') then
     return jsonb_build_object('status','conflict');
    end if;
    if revision.committed_at is not null then return pyplot_workspace_private.metadata(revision)||jsonb_build_object('status','ready'); end if;
    return jsonb_build_object('status','staged','revision',rid);
   end if;
   if exists(select 1 from pyplot_workspace_private.deleted d where d.owner_id=actor and d.workspace_id=wid) then
    return jsonb_build_object('status','conflict');
   end if;
   select w.current_revision into current_id from pyplot_workspace_private.workspaces w where w.owner_id=actor and w.workspace_id=wid;
   if current_id is distinct from expected then return jsonb_build_object('status','conflict'); end if;
   if (select count(*) from pyplot_workspace_private.revisions q where q.owner_id=actor and q.committed_at is null)>=4
    or (select coalesce(sum(q.total_bytes),0) from pyplot_workspace_private.revisions q where q.owner_id=actor)+declared_bytes>max_total
    or (current_id is null and (workspace_count>=32 or workspace_count+tombstone_count>=1024)) then
    return jsonb_build_object('status','limit');
   end if;
   insert into pyplot_workspace_private.revisions(owner_id,revision_id,workspace_id,parent_revision,name,format_version,total_bytes,digest)
    values(actor,rid,wid,expected,name_value,1,declared_bytes,decode(input->>'digest','hex'));
   return jsonb_build_object('status','staged','revision',rid);
  when 'append' then
  if jsonb_typeof(input->'body') is distinct from 'string' or coalesce(input->>'digest','') !~ '^[0-9a-f]{64}$'
   or length(input->>'body')>chunk_size*2 then return jsonb_build_object('status','invalid'); end if;
   select * into revision from pyplot_workspace_private.revisions q where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid;
   if not found or revision.committed_at is not null then return jsonb_build_object('status','not-found'); end if;
   part_bytes := least(chunk_size,revision.total_bytes-part_number*chunk_size);
  if part_bytes<=0 or length(input->>'body')<>part_bytes*2 or input->>'body' !~ '^[0-9a-f]+$' then return jsonb_build_object('status','invalid'); end if;
   chunk_body := decode(input->>'body','hex');
   chunk_digest := sha256(chunk_body);
   if chunk_digest<>decode(input->>'digest','hex') or (part_number=0 and substring(chunk_body from 1 for 10)<>decode('5059504c4f545753310a','hex')) then
    return jsonb_build_object('status','corrupt');
   end if;
   insert into pyplot_workspace_private.payloads(owner_id,revision_id,part,body,digest)
    values(actor,rid,part_number,chunk_body,chunk_digest) on conflict do nothing;
   if not exists(select 1 from pyplot_workspace_private.payloads p where p.owner_id=actor and p.revision_id=rid
     and p.part=part_number and p.digest=chunk_digest) then return jsonb_build_object('status','conflict'); end if;
   return jsonb_build_object('status','staged');
  when 'commit' then
   select * into revision from pyplot_workspace_private.revisions q where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid;
   if not found then return jsonb_build_object('status','not-found'); end if;
   if revision.committed_at is not null then return pyplot_workspace_private.metadata(revision)||jsonb_build_object('status','ready'); end if;
   select w.current_revision into current_id from pyplot_workspace_private.workspaces w where w.owner_id=actor and w.workspace_id=wid;
   if current_id is distinct from revision.parent_revision
    or exists(select 1 from pyplot_workspace_private.deleted d where d.owner_id=actor and d.workspace_id=wid) then
    return jsonb_build_object('status','conflict');
   end if;
   if current_id is null and (workspace_count>=32 or workspace_count+tombstone_count>=1024) then
    return jsonb_build_object('status','limit');
   end if;
   part_count := (revision.total_bytes+chunk_size-1)/chunk_size;
   seen := 0;
   digest_state := decode(repeat('00',32),'hex');
   for packet in select p.part,p.digest,length(p.body) as bytes from pyplot_workspace_private.payloads p
     where p.owner_id=actor and p.revision_id=rid order by p.part
   loop
    if packet.part<>seen or packet.bytes<>least(chunk_size,revision.total_bytes-seen*chunk_size) then
     return jsonb_build_object('status','incomplete');
    end if;
    digest_state := sha256(digest_state||packet.digest);
    seen := seen+1;
   end loop;
   if seen<>part_count then return jsonb_build_object('status','incomplete'); end if;
   if not revision.restore_validated then return jsonb_build_object('status','validation-required'); end if;
  if digest_state<>revision.digest or not pyplot_workspace_private.valid_payload(revision) then
   return jsonb_build_object('status','corrupt');
  end if;
   -- Validation can also outlast the grant, especially for large archives.
   if not coalesce(pyplot_workspace_private.entitled(actor,clock_timestamp()),false) then return jsonb_build_object('status','denied'); end if;
   update pyplot_workspace_private.revisions q set committed_at=statement_timestamp() where q.owner_id=actor and q.revision_id=rid returning * into revision;
   insert into pyplot_workspace_private.workspaces(owner_id,workspace_id,current_revision) values(actor,wid,rid)
    on conflict (owner_id,workspace_id) do update set current_revision=excluded.current_revision;
   delete from pyplot_workspace_private.revisions q where q.owner_id=actor and q.workspace_id=wid and q.committed_at is not null
    and q.revision_id in (
     select old.revision_id from pyplot_workspace_private.revisions old
      where old.owner_id=actor and old.workspace_id=wid and old.committed_at is not null and old.revision_id<>rid
      order by old.committed_at desc,old.revision_id offset 2
    );
   return pyplot_workspace_private.metadata(revision)||jsonb_build_object('status','ready');
  when 'abort' then
   delete from pyplot_workspace_private.revisions q where q.owner_id=actor and q.workspace_id=wid and q.revision_id=rid and q.committed_at is null;
   return jsonb_build_object('status','aborted');
  when 'delete' then
   select w.current_revision into current_id from pyplot_workspace_private.workspaces w where w.owner_id=actor and w.workspace_id=wid;
   if current_id is null then return jsonb_build_object('status','not-found'); end if;
   if current_id is distinct from expected then return jsonb_build_object('status','conflict'); end if;
   insert into pyplot_workspace_private.deleted(owner_id,workspace_id) values(actor,wid);
   delete from pyplot_workspace_private.workspaces w where w.owner_id=actor and w.workspace_id=wid;
   delete from pyplot_workspace_private.revisions q where q.owner_id=actor and q.workspace_id=wid;
   return jsonb_build_object('status','deleted');
  end case;
 end;
 $$;
 revoke all on function public.pyplot_workspace_cloud(text,jsonb) from public, anon, authenticated;
 grant execute on function public.pyplot_workspace_cloud(text,jsonb) to authenticated;

 -- Only the trusted publisher can read staged bytes or certify publication.
 create function public.pyplot_workspace_cloud_stage(actor uuid, workspace uuid, revision uuid, stage uuid, part_offset integer)
 returns jsonb language plpgsql security definer set search_path='' as $$
 declare total integer; parts jsonb;
 begin
  if not coalesce(pyplot_workspace_private.entitled(actor),false) then return jsonb_build_object('status','denied'); end if;
  select q.total_bytes into total from pyplot_workspace_private.revisions q
   where q.owner_id=$1 and q.workspace_id=$2 and q.revision_id=$3 and q.stage_id=$4
    and q.committed_at is null and q.created_at>=now()-interval '24 hours';
  if not found then return jsonb_build_object('status','not-found'); end if;
  if part_offset is null or part_offset not between 0 and 639 or part_offset*262144>=total then
   return jsonb_build_object('status','invalid');
  end if;
  select jsonb_agg(jsonb_build_object('part',p.part,'body',encode(p.body,'base64')) order by p.part) into parts
   from pyplot_workspace_private.payloads p
   join pyplot_workspace_private.revisions q on (q.owner_id,q.revision_id)=(p.owner_id,p.revision_id)
   where q.owner_id=$1 and q.workspace_id=$2 and q.revision_id=$3 and q.stage_id=$4 and q.committed_at is null
     and p.part>=part_offset and p.part<part_offset+16;
  return jsonb_build_object('status','staged','parts',coalesce(parts,'[]'::jsonb));
 end;
 $$;
 revoke all on function public.pyplot_workspace_cloud_stage(uuid,uuid,uuid,uuid,integer) from public, anon, authenticated;
 grant execute on function public.pyplot_workspace_cloud_stage(uuid,uuid,uuid,uuid,integer) to service_role;

 create function public.pyplot_workspace_cloud_attest(actor uuid, workspace uuid, revision uuid, stage uuid, digest text)
 returns jsonb language plpgsql security definer set search_path='' as $$
 begin
  if not coalesce((select enabled from pyplot_workspace_private.activation where singleton),false) then
   return jsonb_build_object('status','disabled');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,785511));
  if not coalesce(pyplot_workspace_private.entitled(actor,clock_timestamp()),false) then return jsonb_build_object('status','denied'); end if;
  update pyplot_workspace_private.revisions q set restore_validated=true
   where q.owner_id=$1 and q.workspace_id=$2 and q.revision_id=$3 and q.stage_id=$4
    and encode(q.digest,'hex')=$5 and q.committed_at is null and q.created_at>=now()-interval '24 hours';
  if not found then return jsonb_build_object('status','conflict'); end if;
  return jsonb_build_object('status','validated');
 end;
 $$;
 revoke all on function public.pyplot_workspace_cloud_attest(uuid,uuid,uuid,uuid,text) from public, anon, authenticated;
 grant execute on function public.pyplot_workspace_cloud_attest(uuid,uuid,uuid,uuid,text) to service_role;

 commit;
