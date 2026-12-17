begin;

create table pyplot_workspace_private.pilot_enrollment (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

alter table pyplot_workspace_private.pilot_enrollment enable row level security;
revoke all on pyplot_workspace_private.pilot_enrollment from public, anon, authenticated;

-- Keep the global switch off until the isolated qualification passes.
-- Installing this migration alone enrolls nobody and grants no cloud access.
create or replace function pyplot_workspace_private.entitled(
  owner uuid, checked_at timestamptz default statement_timestamp()
)
returns boolean language sql stable security definer set search_path='' as $$
  select owner is not null
     and coalesce((select enabled from pyplot_workspace_private.activation where singleton), false)
     and exists (
       select 1 from pyplot_workspace_private.pilot_enrollment p
       where p.user_id=owner and p.expires_at>checked_at
     )
     and exists (
       select 1 from public.user_access_grants g
       where g.user_id=owner and g.access_key='administrator'
         and (g.expires_at is null or g.expires_at>checked_at)
     )
     and exists (
       select 1 from auth.users u where u.id=owner and u.email_confirmed_at is not null
         and (u.banned_until is null or u.banned_until<=checked_at)
     );
$$;
revoke all on function pyplot_workspace_private.entitled(uuid,timestamptz) from public, anon, authenticated;

commit;
