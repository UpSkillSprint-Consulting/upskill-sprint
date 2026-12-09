# Workspace persistence security assessment

The relevant trust boundaries are the verified PyPlot administrator session, worker message routing, local browser origin, portable file parser, and server-side cloud RPC. The worker stages and validates data before replacing live state. The portable reader bounds allocations and validates structural references and digests. The current production worker disables portable import.

Browser data is scoped to the verified owner through the application. It remains accessible to people with effective control over the browser origin or profile. For cloud storage, authenticated ownership, account consent, activation, quotas, and expected revisions are checked on the server. The isolated test bridge supplies controlled identities. Hosted gateway verification requires an isolated Supabase environment.

[Cloud persistence and test boundary](PHASE_1_11_CLOUD_PERSISTENCE.md)
