# PyPlot workspace storage rollout

The checked-in build retains administrator-only access and disables cloud connections. Opening a portable file uses the worker's existing archive validator. Export a complete .ppw from the Workspace dialog and use **Open a workspace file** on another device. The file may contain raw data and is unencrypted. Opening it never uploads it or overwrites the previously saved project. Browser saves remain scoped to origin, profile and signed-in account.

| Verified account after member release | Local and portable | Cloud allowance |
| --- | --- | --- |
| Registered or Special | Yes | None |
| Premium | Yes | 50,000,000 bytes |
| Administrator | Yes | 536,870,912 bytes |

Cloud usage counts all staged and retained revisions, up to three committed revisions per workspace. A new revision needs room before older history is trimmed. A single archive is limited to 160 MiB and the remaining allowance. Actual provider usage also includes pending cleanup, request traffic and metadata. Saving requires explicit upload consent. There is no automatic migration of local copies.

## Deleting a cloud workspace

Deletion checks the owner and expected revision before releasing quota. The same transaction removes the workspace, all retained revisions, staged uploads and any legacy payload rows. A deletion marker containing only the owner ID, workspace ID and time prevents stale clients from recreating it for 30 days. Independent browser saves, local recovery files and exports stay on the device.

The publisher immediately requests deletion of up to 2,500 object parts under that owner and workspace, including old versions awaiting cleanup. Supabase usage figures may lag. A failed or partial response leaves the workspace deleted and reports pending cleanup. The scheduled sweep handles leftovers, including uploads that finish after deletion. Provider backups follow the provider’s retention policy.

## Isolated qualification and cutover

1. Use an isolated Supabase project first. Back up the database. Stop uploads and let pending stages finish or expire. Apply the private objects migration after the three existing PyPlot migrations. It refuses to run with outstanding uploads. Existing committed PostgreSQL payloads remain readable through the legacy read path. New chunks are immutable objects in the private pyplot-private bucket. The database retains revision metadata, authorization, quotas and publication state.
2. Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the server environment. Keep privileged credentials outside the client build. Set PYPLOT_CLOUD_PUBLISH_ENABLED and PYPLOT_OBJECT_CLEANUP_ENABLED to true for the server. Set PYPLOT_OBJECT_BUILD_ENABLED to true at build time. Deploy the migration, gateway and build together while uploads are paused. The old pilot build alone cannot write to the new backend.
3. Keep the existing activation and expiring pilot enrollment checks. Verify with enrolled administrators first. Only after separate approval for member access, set PYPLOT_MEMBER_RELEASE_ENABLED to true at build time. Premium uploads additionally require members_enabled and enabled on pyplot_workspace_private.activation and a current pilot enrollment. A Premium grant alone never enables uploads.
4. Verify actual Storage access policies, upload and read from different devices, cancellation, expired grants, retries, quota enforcement and account isolation. Check immediate Storage deletion and retry after an interrupted removal. The sweep runs every 15 minutes and removes up to 500 orphaned parts older than five minutes per run. Monitor the backlog, Storage egress, function timeouts and database usage before widening access.
5. To pause cloud use, turn off activation and publishing. Retain the private bucket, revision metadata and reader for recovery. Reverting only the schema would strand new archives. Never delete legacy data as part of a rollback.
