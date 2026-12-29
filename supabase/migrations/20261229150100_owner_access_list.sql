-- "Accounts with a level" for the owner's Accounts page. Requires supabase/owner-access-admin.sql.
-- Read-only and additive. The site owner only. Lists accounts above Registered, 25 at a time.
begin;

create function access_private.list_access(find_email text, page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  wanted text := lower(btrim(coalesce(find_email,'')));
  total bigint;
  people jsonb;
begin
  if actor is null or not exists (
    select 1 from access_private.site_owner o join auth.users u on u.id=o.user_id
    where o.user_id=actor and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until < now())
  ) then raise exception 'Only the site owner can manage account access.' using errcode='42501'; end if;
  if length(wanted) > 254 or page_offset is null or page_offset not between 0 and 100000 then
    raise exception 'Invalid list request.' using errcode='22023';
  end if;
  with matches as materialized (
    select g.user_id,u.email,g.access_key as level,g.expires_at,
      case when g.expires_at<=now() then 'expired' else 'granted' end as access_status,
      exists(select 1 from access_private.site_owner o where o.user_id=g.user_id) as is_owner
    from public.user_access_grants g join auth.users u on u.id=g.user_id
    where g.access_key<>'registered' and (wanted='' or strpos(lower(u.email),wanted)>0)
  ), page as (
    select * from matches order by access_status<>'granted',lower(email),user_id offset page_offset limit 25
  )
  select (select count(*) from matches),
    (select coalesce(jsonb_agg(p order by p.access_status<>'granted',lower(p.email),p.user_id),'[]'::jsonb) from page p)
    into total,people;
  return jsonb_build_object('people',people,'total',total);
end $$;
create function public.owner_list_access(find_email text default null, page_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select access_private.list_access(find_email,page_offset);
$$;
revoke all on function access_private.list_access(text,integer), public.owner_list_access(text,integer) from public,anon,authenticated;
grant execute on function access_private.list_access(text,integer), public.owner_list_access(text,integer) to authenticated;

commit;
