# Phase 1.11 requirements trace

Each row links to the current evidence. A linked implementation does not establish exact-head acceptance. Rows with known gaps identify the missing verification.

[Machine-readable reconciliation](PHASE_1_11_REQUIREMENTS_EVIDENCE.json) preserves all 242 identifiers with package, implementation, execution scope, and disposition. Verified rows record the preceding immutable evidence revision. Final-candidate evidence is qualified separately on PR #449.

## PART A — MISSION, AUTHORITY AND EXECUTION RULES

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 1 | Primary assignment | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 2 | Autonomous execution requirement | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 3 | Authorized actions | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 4 | Prohibited actions | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 5 | Source-of-truth hierarchy | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 6 | Repository inspection | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 7 | Baseline qualification | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 8 | Phase boundary | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |

## PART C — WP-01: PERSISTENCE ARCHITECTURE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 9 | Shared persistence service | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |
| 10 | Architectural separation | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |
| 11 | Storage abstraction | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |
| 12 | Supported persistence modes | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Cloud adapter isolated. Production operation disabled. |
| 13 | Existing registry integration | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |
| 14 | Worker integration | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |
| 15 | Architectural decision records | [Evidence](PHASE_1_11_ARCHITECTURE.md) | Evidence linked. Final candidate acceptance pending. |

## PART D — WP-02: VERSIONED WORKSPACE SCHEMA

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 16 | Workspace identity | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 17 | Workspace manifest | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 18 | Schema extensibility | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 19 | Strict schema validation | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 20 | Persistable versus transient state | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 21 | Canonical representation | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |

## PART E — WP-03: SERIALIZATION AND DESERIALIZATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 22 | Lossless serialization | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 23 | Numerical integrity | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 24 | Missingness integrity | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 25 | Temporal integrity | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 26 | Columnar serialization | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 27 | Compression | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 28 | Integrity verification | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |
| 29 | Serialization round-trip tests | [Evidence](PHASE_1_11_SERIALIZATION_CONTRACT.md) | Evidence linked. Final candidate acceptance pending. |

## PART F — WP-04: BROWSER-LOCAL PERSISTENCE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 30 | Browser storage evaluation | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | IndexedDB implemented. Alternative evaluation limited to suitability and the current architecture. |
| 31 | Storage initialization | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 32 | Account isolation | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 33 | Local storage consent | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 34 | Storage availability | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 35 | Atomic save protocol | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 36 | Local storage quotas | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 37 | Local persistence cleanup | [Evidence](PHASE_1_11_LOCAL_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |

## PART G — WP-05: CLOUD PERSISTENCE INFRASTRUCTURE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 38 | Cloud architecture inspection | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Inspected policies and role grants. Hosted gateway unavailable. |
| 39 | Cloud persistence scope | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Final hosted Auth and REST replay must exercise the remediated migration. |
| 40 | Metadata and payload separation | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 41 | Database migration preparation | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 42 | Row-level security | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 43 | Storage object authorization | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Private PostgreSQL chunks. No public object storage path. |
| 44 | Separate cloud consent | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 45 | Cloud transaction protocol | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 46 | Network failure handling | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Native and browser retry regressions pass at tested candidates. Final hosted browser replay remains a distinct requirement. |
| 47 | Cloud feature flags | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Evidence linked. Final candidate acceptance pending. |
| 48 | Cloud qualification evidence | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Historical real-Gateway results are tied to the preceding head. Final isolated operator access and migration verification are needed. |

## PART H — WP-06: WORKSPACE MANAGEMENT

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 49 | Workspace management interface | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 50 | Workspace list | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 51 | Workspace search and sorting | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 52 | Duplicate workspace | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 53 | Workspace deletion | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 54 | Storage mode transitions | [Evidence](PHASE_1_11_USER_GUIDE.md) | Session-to-local flow exercised. Cloud transition unavailable in production. |

## PART I — WP-07: DATASET AND REVISION PERSISTENCE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 55 | Multi-dataset support | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 56 | Historical revisions | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 57 | Immutable dataset pins | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 58 | Shared storage | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 59 | Restore resource preflight | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |
| 60 | Atomic restoration | [Evidence](PHASE_1_11_WORKSPACE_SCHEMA.md) | Evidence linked. Final candidate acceptance pending. |

## PART J — WP-08: TRANSFORMATION AND LINEAGE PERSISTENCE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 61 | Transformation recipe persistence | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 62 | Derived dataset persistence | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 63 | Multi-parent lineage | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 64 | Materialized versus recipe-based restoration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 65 | Safe recipe restoration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART K — WP-09: DATA EXPLORER STATE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 66 | Persisted explorer settings | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 67 | Display versus analytical operations | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 68 | State validation | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 69 | Transient explorer state | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART L — WP-10: UNIVERSAL VARIABLE SELECTOR PERSISTENCE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 70 | Selector configuration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 71 | Multiple-variable selection | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 72 | Stable identity restoration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 73 | Advanced configuration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Single currently selected configuration captures advanced fields in scope. Full advanced option matrix not replayed. |
| 74 | Editability after restoration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART M — WP-11: ANALYSIS DATA PROVIDER CONFIGURATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 75 | Provider specification persistence | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 76 | Do not persist live provider handles | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 77 | Revalidation on restore | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 78 | Analytical equivalence | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Eight SQLite fixture families passed. Independent specialist acceptance covers the initial four. |
| 79 | Minimal consumer integration | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART N — WP-12: SAVE, AUTOSAVE AND DIRTY STATE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 80 | Manual save | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 81 | Save As | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 82 | Dirty-state tracking | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 83 | Optional autosave | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 84 | Concurrent modifications during save | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 85 | Unsaved-change protection | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 86 | Save progress | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 87 | Save cancellation | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |

## PART O — WP-13: RECOVERY AND RESTORATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 88 | Interrupted-save recovery | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 89 | Recovery scenarios | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Reload and transaction replay evidence linked. Full restart and all injected faults still pending. |
| 90 | Corrupted workspace detection | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 91 | Recovery interface | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 92 | Worker failure | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 93 | Browser restart | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Page reload tested in both engines through fixtures. Full browser and application restart evidence pending. |
| 94 | Recovery diagnostics | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |

## PART P — WP-14: SCHEMA MIGRATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 95 | Versioned migration framework | [Evidence](PHASE_1_11_RECOVERY_AND_MIGRATION.md) | Evidence linked. Final candidate acceptance pending. |
| 96 | Migration compatibility | [Evidence](PHASE_1_11_RECOVERY_AND_MIGRATION.md) | Evidence linked. Final candidate acceptance pending. |
| 97 | Non-destructive migration | [Evidence](PHASE_1_11_RECOVERY_AND_MIGRATION.md) | Evidence linked. Final candidate acceptance pending. |
| 98 | Migration tests | [Evidence](PHASE_1_11_RECOVERY_AND_MIGRATION.md) | Native migration and unsupported-version tests pass. Browser migration run remains pending. |
| 99 | Migration security | [Evidence](PHASE_1_11_RECOVERY_AND_MIGRATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART Q — WP-15: WORKSPACE PORTABILITY

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 100 | Portable workspace format | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 101 | Export options | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 102 | Export consent | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 103 | Safe import | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 104 | Identity collision handling | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 105 | Export-import round trip | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Evidence linked. Final candidate acceptance pending. |
| 106 | Cross-browser portability | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | No archive exchanged directly between the two real browser contexts in the current evidence. |
| 107 | Cross-device portability | [Evidence](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md) | Requires both transfer directions using two different physical devices. Use the repository operator kit. |

## PART R — WP-16: CONCURRENCY AND SYNCHRONIZATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 108 | Revision concurrency | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |
| 109 | Multiple browser tabs | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |
| 110 | Conflicting saves | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |
| 111 | Conflict resolution | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |
| 112 | Cloud synchronization | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Isolated cloud publication and retry. Online production synchronization disabled. |
| 113 | Offline behavior | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Browser offline and hosted functional evidence exists for the preceding head. Replay the final adapter and migration. |
| 114 | Retry idempotency | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |
| 115 | Stale responses | [Evidence](PHASE_1_11_REVISION_AND_CONCURRENCY.md) | Evidence linked. Final candidate acceptance pending. |

## PART S — WP-17: SECURITY, PRIVACY AND DATA GOVERNANCE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 116 | Threat model | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 117 | Authorization boundaries | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 118 | Account switching | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 119 | Session expiration | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Real Auth expiry passed on the preceding head. Final hosted JWT and expiry-lock replay remain separate. |
| 120 | Data minimization | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 121 | Telemetry restrictions | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 122 | Retention policy | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 123 | Consent withdrawal | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 124 | Encryption assessment | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 125 | Shared-device security | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 126 | Feature-flag regression | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |
| 127 | Security findings | [Evidence](PHASE_1_11_SECURITY_ASSESSMENT.md) | Evidence linked. Final candidate acceptance pending. |

## PART T — USER EXPERIENCE AND ACCESSIBILITY

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 128 | Professional workspace interface | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 129 | Workspace toolbar | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 130 | Workspace manager | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 131 | Save-status visibility | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 132 | Consent experience | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 133 | Accessibility | [Evidence](PHASE_1_11_USER_GUIDE.md) | An actual screen-reader operator must execute the focused human accessibility script. |
| 134 | Visual proportions | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 135 | No dead controls | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 136 | Restore-to-edit workflow | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |

## PART U — WP-18: PERFORMANCE AND RESOURCE QUALIFICATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 137 | Required benchmark shapes | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | All five shapes passed locally in both browsers. Exact-head hosted artifacts pending. |
| 138 | Additional benchmark scenarios | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Additional composition and lineage are exercised for correctness. Complete performance datasets pending. |
| 139 | Real worker execution | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |
| 140 | Browser engines | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Chromium and WebKit storage and cloud fixtures exercised. Final exact-head timing pending. |
| 141 | Performance measurements | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Initial local timings, cancellation and responsiveness measured. Full component and staging metric coverage pending. |
| 142 | Proposed initial performance budgets | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |
| 143 | Responsiveness budgets | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |
| 144 | Benchmark methodology | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |
| 145 | Memory accounting | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Linux PSS sampling implemented. Local Windows results exclude process PSS. |
| 146 | Resource exhaustion | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Browser quota and archive/resource limits exercised independently. Full exhaustion matrix outstanding. |
| 147 | Repeated save and restore | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |
| 148 | Performance remediation | [Evidence](PHASE_1_11_PERFORMANCE_QUALIFICATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART V — WP-19: INDEPENDENT VALIDATION, TESTING AND INTEGRATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 149 | Independent reference validation | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Independent SQLite queries verify eight synthetic families. |
| 150 | Reference comparisons | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 151 | Analytical equivalence validation | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 152 | Required synthetic dataset families | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Eight of eight families passed. Independent specialist review of the four additions is pending. |
| 153 | Manufacturing fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 154 | Marketing fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | SQLite replay passed. Independent specialist review pending. |
| 155 | Financial fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 156 | Mining fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | SQLite replay passed. Independent specialist review pending. |
| 157 | Healthcare fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 158 | Retail fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | Evidence linked. Final candidate acceptance pending. |
| 159 | Engineering fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | SQLite replay passed. Independent specialist review pending. |
| 160 | Environmental fixture | [Evidence](PHASE_1_11_REFERENCE_VALIDATION.md) | SQLite replay passed. Independent specialist review pending. |
| 161 | Unit tests | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 162 | Integration tests | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 163 | Property-based and adversarial tests | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Targeted adversarial checks exist. Broad generative property tests pending. |
| 164 | Metamorphic tests | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Multiple round-trip equivalence checks exist. Full metamorphic suite pending. |
| 165 | Failure injection | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 166 | Browser journey A — Session-only default | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 167 | Browser journey B — Local save | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 168 | Browser journey C — Multiple datasets | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 169 | Browser journey D — Historical revisions | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 170 | Browser journey E — Transformations | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Native lineage tests passed. Dedicated browser restore journey pending. |
| 171 | Browser journey F — Multiple-parent lineage | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Native multi-parent lineage test passed. Dedicated browser journey pending. |
| 172 | Browser journey G — Explorer state | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 173 | Browser journey H — Variable Selector | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 174 | Browser journey I — Analysis Data Provider | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 175 | Browser journey J — Autosave | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 176 | Browser journey K — Interrupted save | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 177 | Browser journey L — Corrupted workspace | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 178 | Browser journey M — Migration | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Native compatibility replay passed. Dedicated browser journey pending. |
| 179 | Browser journey N — Portable workspace | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Browser export and production gate exercised. Isolated cross-browser import journey pending. |
| 180 | Browser journey O — Multiple tabs | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 181 | Browser journey P — Account switching | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 182 | Browser journey Q — Quota exhaustion | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 183 | Browser journey R — Cancellation | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 184 | Browser journey S — Workspace deletion | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 185 | Browser journey T — Cloud persistence | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Final exact-head hosted publication requires a scoped isolated credential and verified updated database functions. |
| 186 | Browser journey U — Cloud failure | [Evidence](PHASE_1_11_CLOUD_PERSISTENCE.md) | Final exact-head hosted interruption, offline, and retry replay requires scoped isolated access. |
| 187 | Browser journey V — Production restrictions | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 188 | Browser journey W — Accessibility and responsiveness | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Requires human assistive-technology verification on the final revision. |
| 189 | Existing import regression | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 190 | Existing analytical regression | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Evidence linked. Final candidate acceptance pending. |
| 191 | Required CI workflows | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Confirm the final exact-head workflow rollup and required Node 22 check. |
| 192 | Full regression against current main | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Recalculate current-main normalized fingerprints at the final revision. |
| 193 | Synthetic merge qualification | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | Verify synthetic merge parents and tree at the final head. |
| 194 | Exact-head qualification | [Evidence](PHASE_1_11_TEST_STRATEGY.md) | The existing Netlify deployment represents the preceding revision. Do not issue a new deployment for this audit. |

## PART W — WP-20: ALL 17 SPECIALIST AUDITS

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 195 | Audit requirement | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 196 | Persona 1 — Software Architect | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 197 | Persona 2 — Frontend Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 198 | Persona 3 — Backend and Database Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 199 | Persona 4 — Data Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 200 | Persona 5 — Data Scientist | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 201 | Persona 6 — Applied Statistician | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 202 | Persona 7 — Quality Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 203 | Persona 8 — UI/UX Designer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 204 | Persona 9 — Accessibility Specialist | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 205 | Persona 10 — Cybersecurity Specialist | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 206 | Persona 11 — Privacy and Data Governance Specialist | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 207 | Persona 12 — Performance Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 208 | Persona 13 — QA Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 209 | Persona 14 — Educational Technology Specialist | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 210 | Persona 15 — Deployment Engineer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 211 | Persona 16 — Maintainability Reviewer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 212 | Persona 17 — End-User Workflow Reviewer | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 213 | Independent reviewer requirement | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Earlier persona records and scoped separate-context reviews do not establish all independent final sign-offs. |
| 214 | Audit remediation loop | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Findings under remediation or verification. See specialist records. |

## PART X — REQUIRED DOCUMENTATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 215 | Documentation location | [Evidence](PHASE_1_11_IMPLEMENTATION.md) | Evidence linked. Final candidate acceptance pending. |
| 216 | Required implementation documents | [Evidence](PHASE_1_11_IMPLEMENTATION.md) | Evidence linked. Final candidate acceptance pending. |
| 217 | Execution register | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 218 | Requirements traceability | [Evidence](PHASE_1_11_TRACEABILITY_AND_FINDINGS.md) | Evidence linked. Final candidate acceptance pending. |
| 219 | User guide | [Evidence](PHASE_1_11_USER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 220 | Developer guide | [Evidence](PHASE_1_11_DEVELOPER_GUIDE.md) | Evidence linked. Final candidate acceptance pending. |
| 221 | Activation and rollback guide | [Evidence](PHASE_1_11_ACTIVATION_AND_ROLLBACK.md) | Evidence linked. Final candidate acceptance pending. |
| 222 | Documentation reconciliation | [Evidence](PHASE_1_11_IMPLEMENTATION.md) | Evidence linked. Final candidate acceptance pending. |

## PART Y — PULL REQUEST AND FINAL QUALIFICATION

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 223 | Single coordinated pull request | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 224 | Commit strategy | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 225 | PR description | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Draft description available. Final exact-head acceptance report pending. |
| 226 | Netlify preview | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Existing hosted preview evidence applies to the preceding revision. Final human checks can use the headed local fixture. |
| 227 | Artifact evidence | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Checkpoint outputs and local evidence available. Exact-head workflow artifact validation pending. |
| 228 | Current-main recheck | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 229 | Final acceptance report | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 230 | Final package matrix | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 231 | Final performance matrix | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 232 | Final security matrix | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 233 | Final audit matrix | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 234 | Final regression matrix | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Final regression matrix pending. |
| 235 | Final approval separation | [Evidence](PHASE_1_11_ACTIVATION_AND_ROLLBACK.md) | Evidence linked. Final candidate acceptance pending. |

## PART Z — DEFINITION OF DONE

| ID | Requirement | Evidence | Review status |
| ---: | --- | --- | --- |
| 236 | Mandatory engineering exit criteria | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Engineering blockers remain. |
| 237 | External approval gates | [Evidence](PHASE_1_11_ACTIVATION_AND_ROLLBACK.md) | An eligible human approval and owner production decisions are separate gates. |
| 238 | Final disposition | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | NOT READY — ENGINEERING BLOCKERS REMAIN. |
| 239 | Genuine blockers | [Evidence](PHASE_1_11_FINAL_ACCEPTANCE_REPORT.md) | Evidence linked. Final candidate acceptance pending. |
| 240 | Resume capability | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 241 | Next phase | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
| 242 | Final instruction | [Evidence](PHASE_1_11_EXECUTION_REGISTER.md) | Evidence linked. Final candidate acceptance pending. |
