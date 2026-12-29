-- "People with access" for the exam, tool and PyPlot admin pages.
-- Requires the exam_access and tool_access migrations and 20261229060000_tool_access_pyplot.sql.
-- Read-only and additive: no table, grant, request or existing function changes. Administrators only.
-- Lists people who hold an individual grant (current or ended), 25 at a time. It never lists other members.
begin;

create function exam_access_private.list_exam_access(find_email text, requested_exam_key text, page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  wanted text := lower(btrim(coalesce(find_email,'')));
  total bigint;
  people jsonb;
begin
  if actor is null or not public.has_access('administrator') or not exists (
    select 1 from auth.users where id=actor and email_confirmed_at is not null
      and (banned_until is null or banned_until <= now())
  ) then raise exception 'Administrator access is required.' using errcode='42501'; end if;
  if length(wanted) > 254 or page_offset is null or page_offset not between 0 and 100000 then
    raise exception 'Invalid list request.' using errcode='22023';
  end if;
  with matches as materialized (
    select g.user_id,u.email,g.exam_key,c.badge,g.expires_at,
      case when g.status<>'active' then 'revoked' when g.expires_at<=now() then 'expired' else 'granted' end as access_status
    from public.user_exam_grants g join auth.users u on u.id=g.user_id join public.exam_catalog c on c.exam_key=g.exam_key
    where (requested_exam_key is null or g.exam_key=requested_exam_key)
      and (wanted='' or strpos(lower(u.email),wanted)>0)
  ), page as (
    select * from matches order by access_status<>'granted',lower(email),user_id,exam_key offset page_offset limit 25
  )
  select (select count(*) from matches),
    (select coalesce(jsonb_agg(p order by p.access_status<>'granted',lower(p.email),p.user_id,p.exam_key),'[]'::jsonb) from page p)
    into total,people;
  return jsonb_build_object('people',people,'total',total,'items',(
    select coalesce(jsonb_agg(jsonb_build_object('key',c.exam_key,'badge',c.badge) order by c.sort_order,c.exam_key),'[]'::jsonb)
    from public.exam_catalog c where c.publication_status='published' ));
end $$;
create function public.admin_list_exam_access(find_email text default null, requested_exam_key text default null, page_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select exam_access_private.list_exam_access(find_email,requested_exam_key,page_offset);
$$;
revoke all on function exam_access_private.list_exam_access(text,text,integer), public.admin_list_exam_access(text,text,integer) from public,anon,authenticated;
grant execute on function exam_access_private.list_exam_access(text,text,integer), public.admin_list_exam_access(text,text,integer) to authenticated;

-- Without a key this lists the Engineering tools. PyPlot is asked for by its key.

create function tool_access_private.list_tool_access(find_email text, requested_tool_key text, page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  wanted text := lower(btrim(coalesce(find_email,'')));
  total bigint;
  people jsonb;
begin
  if actor is null or not public.has_access('administrator') or not exists (
    select 1 from auth.users where id=actor and email_confirmed_at is not null
      and (banned_until is null or banned_until <= now())
  ) then raise exception 'Administrator access is required.' using errcode='42501'; end if;
  if length(wanted) > 254 or page_offset is null or page_offset not between 0 and 100000 then
    raise exception 'Invalid list request.' using errcode='22023';
  end if;
  with matches as materialized (
    select g.user_id,u.email,g.tool_key,c.badge,g.expires_at,
      case when g.status<>'active' then 'revoked' when g.expires_at<=now() then 'expired' else 'granted' end as access_status
    from public.user_tool_grants g join auth.users u on u.id=g.user_id join public.tool_catalog c on c.tool_key=g.tool_key
    where (requested_tool_key is null or g.tool_key=requested_tool_key) and (requested_tool_key is not null or c.directory_listed)
      and (wanted='' or strpos(lower(u.email),wanted)>0)
  ), page as (
    select * from matches order by access_status<>'granted',lower(email),user_id,tool_key offset page_offset limit 25
  )
  select (select count(*) from matches),
    (select coalesce(jsonb_agg(p order by p.access_status<>'granted',lower(p.email),p.user_id,p.tool_key),'[]'::jsonb) from page p)
    into total,people;
  return jsonb_build_object('people',people,'total',total,'items',(
    select coalesce(jsonb_agg(jsonb_build_object('key',c.tool_key,'badge',c.badge) order by c.sort_order,c.tool_key),'[]'::jsonb)
    from public.tool_catalog c where c.publication_status='published' and c.directory_listed));
end $$;
create function public.admin_list_tool_access(find_email text default null, requested_tool_key text default null, page_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select tool_access_private.list_tool_access(find_email,requested_tool_key,page_offset);
$$;
revoke all on function tool_access_private.list_tool_access(text,text,integer), public.admin_list_tool_access(text,text,integer) from public,anon,authenticated;
grant execute on function tool_access_private.list_tool_access(text,text,integer), public.admin_list_tool_access(text,text,integer) to authenticated;

commit;
