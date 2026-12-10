# Workspace persistence security assessment

The relevant trust boundaries are the verified PyPlot administrator session, worker message routing, local browser origin, portable file parser, and server-side cloud RPC. The worker stages and validates data before replacing live state. The portable reader bounds allocations and validates structural references and digests. The current production worker disables portable import.

Browser data is scoped to the verified owner through the application. It remains accessible to people with effective control over the browser origin or profile. Cloud storage checks authenticated ownership, account consent, activation, quotas, and expected revisions at the server boundary. The isolated PostgreSQL bridge supplies controlled identities and the hosted replay uses disposable identities from the real gateway. The [hosted replay](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7569895587) applies to its recorded head and project. Keep the privileged key in the trusted process and use a fresh scoped operator token for any final-head replay.

[Cloud persistence and test boundary](PHASE_1_11_CLOUD_PERSISTENCE.md)
