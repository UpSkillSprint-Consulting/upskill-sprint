-- PyPlot joins the individually granted tools. Administrators manage it at /admin-pyplot-access.
-- Requires 20261011200555_tool_access.sql. Additive: grants nobody access, and changes no grant, request,
-- membership or function permission. can_access_tool('pyplot') then answers from grants, expiry and live accounts.
begin;

-- PyPlot has its own page, so it stays out of the Engineering tools directory, whose page accepts
-- exactly the tools it has cards for.
alter table public.tool_catalog add column directory_listed boolean not null default true;
comment on column public.tool_catalog.directory_listed is
  'Whether get_my_tool_directory returns the tool. Listing never affects access.';

insert into public.tool_catalog (tool_key, display_name, badge, publication_status, sort_order, directory_listed)
values ('pyplot', 'PyPlot Workspace', 'PyPlot', 'published', 40, false);

create or replace function public.get_my_tool_directory()
returns table (tool_key text, display_name text, badge text, publication_status text,
  access_status text, can_use boolean, expires_at timestamptz, grant_revision bigint,
  request_status text, request_revision bigint, requested_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select a.tool_key,a.display_name,a.badge,a.publication_status,a.access_status,
    a.can_use,a.expires_at,a.grant_revision,r.status,coalesce(r.revision,0),r.requested_at
  from public.get_my_tool_access() a
  join public.tool_catalog e on e.tool_key=a.tool_key
  left join public.tool_access_requests r on r.tool_key=a.tool_key and r.user_id=(select auth.uid())
  where a.publication_status <> 'retired' and e.directory_listed
  order by e.sort_order,e.tool_key;
$$;

commit;
