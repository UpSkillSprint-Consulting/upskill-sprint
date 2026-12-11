# Independent cloud grant-expiry and trusted certification review

Reviewed application revision: `37fe226c333c476723bbf1da9e947ced704903f9`. The grant-clock fix was introduced in `346745ef10dfea98437fe2c050397452e09162d9`. This is a separate-context technical review. The reviewer did not author the migration, trusted publisher, adapter or tests. Coverage and approval are scoped to these files and outcomes. Production, owner risk acceptance and GitHub approval are outside this review.

## Scope and disposition

The reviewed change corrects authorization decisions for writes that may spend part of a database statement waiting or validating. I accept the grant-expiry remediation and the trusted certification boundary in the reviewed source and test scope. The isolated hosted report carries the previous exact-application-head gateway, JWT expiry and interrupted-upload evidence. This review ran synthetic, in-memory tests only, and made no external Supabase or production changes. It does not close the signed-in application-menu journeys or the activation gate.

## What I verified in source

- The private entitlement predicate uses a supplied check time to evaluate the Administrator grant expiry and account ban. Existing reads keep the default statement-time contract. Mutation paths acquire a per-actor transaction lock and then pass the current wall clock to the predicate. The commit path validates all ordered parts and their digest, requires a service certificate, checks the archive structure, and calls the wall-clock entitlement predicate again immediately before publishing the revision and moving the head. Both revision updates and the pointer update run in the same transaction.
- The public workspace RPC derives its actor from `auth.uid()`, allowlists fields per operation and ties reads and mutations to that actor. The schema is disabled by default. Its private tables enable RLS. Client roles have no direct table or schema access. The service stage and certification RPCs are executable by `service_role` only. An ordinary authenticated owner cannot grant a restore certificate. A certificate is tied to the same actor, workspace, revision, stage identifier and digest, and an expired, replaced or already-committed stage cannot be newly certified.
- The trusted publisher resolves the JWT through the Auth boundary before reading the caller's stage. Its service call fetches only the matched stage in bounded pages. The publisher checks exact chunk sizes and cumulative digest, then runs the same complete-snapshot validator used before restore. It checks the same user again immediately before certification and publishes through the caller's JWT. This preserves the separate attest and owner-commit boundaries. Redirects are disallowed and the publisher is disabled unless explicitly configured.
- A new certificate alone does not make a revision visible. Reads and metadata limit visibility to committed revisions. The commit's expected-parent and tombstone checks prevent replacing a newer head or resurrecting a deleted workspace.

[Migration](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/37fe226c333c476723bbf1da9e947ced704903f9/supabase/migrations/20261207190000_pyplot_workspace_cloud.sql) · [Trusted publisher](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/37fe226c333c476723bbf1da9e947ced704903f9/netlify/functions/pyplot-workspace-publish.mjs) · [Auth lookup](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/37fe226c333c476723bbf1da9e947ced704903f9/netlify/functions/_shared/supabase-access.mjs)

## Independently executed evidence

All **9 tests passed** using Node 24.22.3 and the project-pinned PGlite 0.5.8 on Windows. The native Windows sandbox could not access this workspace's package file on the first invocation. After authorizing local dependency access, the same test command passed. The fixture bootstraps the migration in an in-memory PostgreSQL instance and supplies synthetic Auth claims through injected request handlers. It does not connect to a hosted Supabase service.

```powershell
node --test tests/pyplot-workspace-cloud-expiry.test.js tests/pyplot-workspace-cloud.test.js
```

The expiry test advances beyond a deadline inside one SQL statement while the statement timestamp remains before expiry. It independently asserts denied certification and denied commit, survival of the previous HEAD and exact previous bytes, invisibility of the uncommitted revision, and successful commit after the fixture restores valid authorization. The test covers the authorization check reached before mutation, while the final post-validation check was source-reviewed. It does not directly isolate an expiry crossing during deep archive validation or run two external HTTP transactions contending for a real database lock. The remaining eight tests covered default-disabled state, direct privileges and RLS, incomplete or interrupted multipart commits, grant/consent withdrawal, idempotent retry, reserved deletion and stale certificate rejection.

Keep the PGlite source/functional result distinct from real JWT expiry through Supabase and a real menu sign-out during active application work. The original hosted functional evidence remains relevant only to the application commit and control path it exercised. A closure revision that changes only documentation or CI should recheck the cloud code, migration and relevant tests have identical Git blob identities before carrying that scoped result forward.

[Exact-head hosted and regression evidence](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685)
