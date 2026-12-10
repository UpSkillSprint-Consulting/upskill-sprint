# Phase 1.11 execution register

Base main at the recorded qualification was `668e5663e6b3d40069c45c2ec20983eea51ff272`, the verified merge of PR #448. The dedicated branch is `feature/pyplot-phase-1-11`. [PR #449](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449) is open for review. Its draft first opened at checkpoint `c010721f6fbe93f5c0924d60d8d0d8e4b88e57fa`.

## Current qualification

The hosted cloud functional replay at application revision `37fe226c333c476723bbf1da9e947ced704903f9` used isolated Supabase Auth and REST. Actual JWT expiry, account isolation, grant revocation, malformed workspace rejection, private staging, same-transaction retry, and exact restored bytes passed. The isolated database was left disabled and empty, the original token lifetime was restored, and the temporary credential was revoked. The hosted test exercised the adapter and trusted publisher. The exact-head application account-menu journeys have their own scope. [Exact-head PR evidence](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685)

The [requirements evidence ledger](PHASE_1_11_REQUIREMENTS_EVIDENCE.json) records evidence and remaining dependencies by numbered requirement. The [closure matrix](PHASE_1_11_REQUIREMENTS_CLOSURE_MATRIX.json) maps the original 86 open rows to a closure action and disposition. The [acceptance report](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) tracks WP-01 through WP-20 and the distinct release gates. The PR closure comment records the actual candidate, current main, synthetic merge, CI outcomes, trial results and operator package. Updated evidence lives in the PR discussion so recording the tested commit does not alter that commit.

To resume, check out `feature/pyplot-phase-1-11` and verify the remote PR head and `main` against the [exact PR report](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7591210650). Inspect open rows in the current requirements ledger and the record-specific [specialist findings](audits/phase-1.11/FINAL-SPECIALIST-REVIEW.md). The next engineering checks are the remaining active-work expiry and per-stage fault cases. Record any source change before applying previous evidence, and check exact workflow results before publishing a new acceptance report. The physical and human operator outputs and the explicit memory risk decision must be supplied separately.

## Historical checkpoints

The implementation checkpoint includes account-scoped IndexedDB and a staged workspace format, a persistence toolbar, explicit consent and save controls, and disabled-by-default cloud infrastructure. Actual worker, IndexedDB, portability and isolated PostgreSQL test outcomes are tracked separately. The hosted preview and current-main comparison must run against the frozen candidate.

| Work packages | Scope | Status |
| --- | --- | --- |
| WP-01 through WP-04 | Architecture, workspace schema, serialization, local storage | Implemented. Native and browser qualification underway. |
| WP-05 | Cloud infrastructure and authorization | Isolated PostgreSQL and adapter qualification underway. Production activation remains gated. |
| WP-06 through WP-16 | Management, datasets, lineage, saved configurations, recovery, migration, portability and concurrency | Local and portable flows implemented. Isolated and hosted boundaries, migration scenarios, and complete evidence remain under review. |
| WP-17 through WP-20 | Governance, performance, regression and specialist acceptance | Verification underway. |

The local Windows run passed 698 native PyPlot tests. Chromium and WebKit passed all five initial local benchmark shapes. Both browsers also passed the isolated cloud loopback fixture against PostgreSQL. The independently exercised IndexedDB path passed both browser engines after chunk records switched to ArrayBuffer. The initial Netlify draft preview redirected anonymous Chromium and WebKit sessions to sign-in.

The next checkpoint is the candidate with the cloud qualification job, migration tests, traceability, and browser remediation. Replay current-main and the final candidate together, confirm all five required workflow runs, and verify preview and artifact identity. Hosted Supabase gateway and JWT behavior require an isolated Supabase environment and test identities. The owner retains production, migration, and merge authorization.

The PR follow-up closes the semantic publication gap in the isolated implementation. A default-off publisher reconstructs a complete staged archive before the SQL commit can make it visible.

## Remediation and acceptance

[PR #449](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449) is open for review with the deploy-preview guard in its title. The preceding head `56e39d0687c9cd26226e0a5f37e1f06c7efc0a1d` passed [hosted gateway qualification](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7569895587), the [acceptance replay](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7570269171), and its six observed workflows. That evidence applies to the preceding head. Final candidate and base identities, acceptance status, and remaining owner actions belong in the [acceptance report](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) and PR discussion.

The follow-up adds permanent fault injection and browser recovery coverage. Its cloud adapter normalizes a native Blob read failure during hashing or upload and retains the transaction ID. The local browser library keeps its table label in view on narrow screens and restores keyboard focus when an action replaces or disables its trigger. The operator kit qualifies portable files with synthetic data and reports the tested revision and machine. Physical-device and human assistive-technology results require their own records.
