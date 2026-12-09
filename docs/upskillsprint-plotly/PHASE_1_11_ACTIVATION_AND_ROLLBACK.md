# Future cloud activation and rollback

In an authorized isolated Supabase project, apply `20261207190000_pyplot_workspace_cloud.sql` and verify the default switch is off. The migration stores staged chunks in private PostgreSQL relations. It requires no public object bucket.

Before enabling cloud operations in production, obtain owner authorization for database changes and feature activation. Step through authorized, unauthorized, expired, and cross-account RPC sessions through the hosted gateway. Verify that local consent and browsing never upload data. Verify cloud consent, interrupted upload, quota, download verification, and deletion. Qualify the production integration path and confirm monitoring excludes analyst payloads.

For rollback, disable the trusted server activation flag and disable the corresponding client entry point. Check that the gateway rejects cloud operations and that local save and export remain available. Preserve committed revisions under the approved retention policy. Use the rollback decision to determine whether any migration reversal is authorized.
