-- Pending Phase 1.11 infrastructure. Apply only in a separately approved environment.
begin;

create function public.pyplot_workspace_cloud_history(workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 history jsonb;
begin
 if not coalesce((select enabled from pyplot_workspace_private.activation where singleton),false) then
  return jsonb_build_object('status','disabled');
 end if;
 if not coalesce(pyplot_workspace_private.authorized(actor),false) then
  return jsonb_build_object('status','denied');
 end if;
 if workspace is null then return jsonb_build_object('status','invalid'); end if;

 select jsonb_agg(item.metadata order by item.is_current desc,item.committed_at desc,item.revision_id)
 into history
 from (
  select pyplot_workspace_private.metadata(r) as metadata,
   r.revision_id=w.current_revision as is_current,r.committed_at,r.revision_id
  from pyplot_workspace_private.workspaces w
  join pyplot_workspace_private.revisions r using (owner_id,workspace_id)
  where w.owner_id=actor and w.workspace_id=workspace and r.committed_at is not null
  order by is_current desc,r.committed_at desc,r.revision_id
  limit 3
 ) item;
 if history is null then return jsonb_build_object('status','not-found'); end if;
 return jsonb_build_object('status','ready','revisions',history);
end;
$$;

revoke all on function public.pyplot_workspace_cloud_history(uuid) from public, anon, authenticated;
grant execute on function public.pyplot_workspace_cloud_history(uuid) to authenticated;

commit;
