# Phase 1.7 execution register

Branch `feature/pyplot-phase-1-7`. Implementation starts from main `b75ee36a283c794ea9dd12434cc6d41e56ab158a`, including merged PRs #440–#444. `102` entries track the technical requirements and closeout deliverables from directive Parts D–T. Parts A–C and U–X govern branch authority, scope, recovery and reporting.

Lifecycle `NOT STARTED → IN PROGRESS → IMPLEMENTED → TESTED → AUDITED → VERIFIED → CLOSED`. The requirement rows describe acceptance and map implementation and evidence. Common dependencies are the pinned registry and Phase 1.5 validation. UI and qualification build on the profiling worker contract. Authorization and immutable data integrity are critical. Remaining functional and qualification rows are high priority. Exact candidate, verified/closed disposition, reviewed changes and artifact provenance are recorded in the final acceptance evidence on the PR.

| Goal | Directive § | Acceptance | Implementation or document | Verification |
| --- | --- | --- | --- | --- |
| SP-01.01 | 10 | Shared architecture and registry pins | statistical-profiling, worker-service | worker pin and invalidation |
| SP-01.02 | 11 | Separate reusable computation from presentation | profile-numeric, profile-discrete, profile-paired, profile-view | reference and browser |
| SP-01.03 | 12 | Validate scoped request and versions | statistical-profiling | worker malformed request fixtures |
| SP-01.04 | 13 | Return typed compact results | statistical-profiling | native contract and benchmark payload |
| SP-01.05 | 14 | Reproduce results from version, selection and method | statistical-profiling | historic pins and cache tests |
| SP-02.01 | 15 | Compute all core numeric summaries and signed counts | profile-numeric | numeric and R differential |
| SP-02.02 | 16 | Document sample/population definitions and mean domains | conventions, profile-numeric | R differential |
| SP-02.03 | 17 | Implement sample minima and typed reasons | profile-numeric | numeric and R reference |
| SP-02.04 | 18 | Handle extreme magnitudes and loss of significance | profile-numeric, profile-binary | analytic and regression |
| SP-02.05 | 19 | Preserve binary64 values through transport | profile-numeric, worker-service | analytic and browser display |
| SP-03.01 | 20 | Compute configurable quantiles and quartiles | profile-numeric | R quantile and edge tests |
| SP-03.02 | 21 | Declare Type 7 interpolation | conventions | R differential |
| SP-03.03 | 22 | Compute adjusted and population shape | profile-numeric | R differential and transforms |
| SP-03.04 | 23 | Compute IQR, MAD and mean absolute deviation | profile-numeric | R differential |
| SP-03.05 | 24 | Reuse sorted values and isolate deviation sort | profile-numeric | profile benchmark |
| SP-04.01 | 25 | Qualify categories, frequencies, proportions and modes | profile-discrete | worker categorical fixtures |
| SP-04.02 | 26 | Preserve distinct stored identities | profile-discrete, profile-view | typed identity and browser |
| SP-04.03 | 27 | Bound labels and high-cardinality output | profile-discrete | worker and profile benchmark |
| SP-04.04 | 28 | Count true and false under existing rules | statistical-profiling | worker Boolean fixture |
| SP-04.05 | 29 | Report temporal range, distinct values and groups | profile-discrete | worker temporal fixture |
| SP-05.01 | 30 | Reuse Phase 1.5 classifications | statistical-profiling, validation-values | worker reconciliation |
| SP-05.02 | 31 | Report completeness with explicit denominator | statistical-profiling | worker overview |
| SP-05.03 | 32 | Distinguish constant and near constant data | profile-numeric, statistical-profiling | native numeric |
| SP-05.04 | 33 | Count repeated typed keys within scope | profile-discrete, statistical-profiling | worker and browser |
| SP-05.05 | 34 | Keep missing separate | statistical-profiling | worker and R reference |
| SP-05.06 | 35 | Exclude censored observations without replacement | statistical-profiling | worker and paired reference |
| SP-05.07 | 36 | Offer clear quality warnings and path to validation | profile-view, statistical-profiling | browser and educator review |
| SP-06.01 | 37 | Compute descriptive fence and outlier counts | profile-numeric | R box reference |
| SP-06.02 | 38 | Preserve samples under diagnostics | statistical-profiling | worker history |
| SP-06.03 | 39 | Report shape and empirical distribution | profile-numeric, profile-view | reference and browser |
| SP-06.04 | 40 | Gate formal normality inference to future scope | conventions, acceptance report | scope review |
| SP-07.01 | 41 | Support one bounded numeric relationship | statistical-profiling, profile-view | worker and browser |
| SP-07.02 | 42 | Maintain row alignment | statistical-profiling | native and R pair cases |
| SP-07.03 | 43 | Compute both covariance denominators | profile-paired, profile-binary | R differential and analytic |
| SP-07.04 | 44 | Compute stable Pearson and explicit undefined results | profile-paired, profile-binary | R differential and signed subnormal |
| SP-07.05 | 45 | Compute Spearman using average tied ranks | profile-paired | R differential |
| SP-07.06 | 46 | Explain complete-pair omissions | statistical-profiling, profile-view | native exclusions and browser |
| SP-07.07 | 47 | Limit pair memory and scope | profile-paired | browser benchmark |
| SP-08.01 | 48 | Render lightweight accessible visual summaries | profile-view | browser rendering and equivalent tables |
| SP-08.02 | 49 | Implement bounded automatic and customizable bins | profile-numeric, profile-view | R and browser |
| SP-08.03 | 50 | Apply explicit bin boundaries | profile-numeric | R and native tests |
| SP-08.04 | 51 | Render exact boxes and observed whiskers | profile-numeric, profile-view | R and browser |
| SP-08.05 | 52 | Render accessible category frequencies | profile-view | browser and DOM review |
| SP-08.06 | 53 | Display quality bars and equivalent table | profile-view | browser |
| SP-08.07 | 54 | Reuse worker result for charts and tables | profile-view | browser and architect review |
| SP-09.01 | 55 | Integrate Statistical Profile panel | index, managed-dataset-views | browser |
| SP-09.02 | 56 | Provide version-aware dataset overview | profile-view | browser |
| SP-09.03 | 57 | Offer type-aware variable selection | profile-view | browser |
| SP-09.04 | 58 | Lay out numeric measures and diagnostics | profile-view | browser |
| SP-09.05 | 59 | Lay out categorical and discrete summaries | profile-view | browser |
| SP-09.06 | 60 | Expose side-by-side and relationship profiles | profile-view | browser |
| SP-09.07 | 61 | Adapt bins, percentiles, detail and CV settings | profile-view | browser including inactive validation |
| SP-09.08 | 62 | Handle pending, ready, empty, cancelled and error states | profile-view | browser and worker |
| SP-09.09 | 63 | Support keyboard, status, responsive and accessible summaries | index, profile-view, wizard.css | browser, access review |
| SP-10.01 | 64 | Use existing dedicated worker | worker-service, worker-client | worker and browser |
| SP-10.02 | 65 | Compute overview and detail lazily | statistical-profiling | worker and profile benchmark |
| SP-10.03 | 66 | Bound allocations and use typed buffers and stable accumulators | profile modules | native and profile benchmark |
| SP-10.04 | 67 | Key bounded cache by all semantic inputs | statistical-profiling | worker and profile benchmark |
| SP-10.05 | 68 | Invalidate mutation, reload and teardown lifetimes | worker-service, statistical-profiling | worker and profile benchmark |
| SP-10.06 | 69 | Cancel scans and suppress publication | worker-client, statistical-profiling | worker and browser |
| SP-10.07 | 70 | Report real scan progress | statistical-profiling | worker and browser |
| SP-10.08 | 71 | Reject stale pin and selection results | profile-view | browser and worker |
| SP-10.09 | 72 | Preserve operation-level role verification | workspace-binding, profile-view | revoked role browser |
| SP-10.10 | 73 | Enforce existing and derived resource limits | statistical-profiling, profile-discrete | worker and profile benchmark |
| SP-11.01 | 74 | Mix independent reference and analytic edge cases | reference validation | R differential suite |
| SP-11.02 | 75 | Generate deterministic reference cases | generate.R | versioned fixture |
| SP-11.03 | 76 | Use varied industry contexts | reference data, user guide | reference and educator review |
| SP-11.04 | 77 | Provide reproducible reference generation | generate.R | byte-for-byte rerun |
| SP-11.05 | 78 | Establish numerical tolerances | reference validation | R differential |
| SP-11.06 | 79 | Compare independently generated outputs | reference tests | 935 comparisons |
| SP-11.07 | 80 | Test numerical properties and transformations | reference and numeric tests | native |
| SP-11.08 | 81 | Record discrepancies and measurements | reference validation | fixture checksum and exact CI |
| SP-12.01 | 82 | Exercise all five shape classes in both engines | benchmark-pyplot-profiling | profiling artifact |
| SP-12.02 | 83 | Record all profiling latency classes | benchmark-pyplot-profiling | profiling artifact |
| SP-12.03 | 84 | Record retained resources and Linux PSS | benchmark-pyplot-profiling | profiling artifact |
| SP-12.04 | 85 | Exercise repeated selection, profiles and lifecycle | benchmark-pyplot-profiling | profiling artifact |
| SP-12.05 | 86 | Exercise very wide and high-cardinality data | benchmark-pyplot-profiling | profiling artifact |
| SP-12.06 | 87 | Gate latency, responsiveness and output limits | benchmark-pyplot-profiling | profiling and predecessor artifact |
| SP-12.07 | 88 | Run actual browser qualification | pyplot-browser-smoke, benchmark-pyplot-profiling | both engines |
| SP-12.08 | 89 | Preserve predecessor performance | pyplot-browser workflow | predecessor artifacts |
| SP-13.01 | 90 | Follow manager active and historical versions | managed-dataset-views, explorer-view | browser |
| SP-13.02 | 91 | Share explorer pin and in-session changes | explorer-view | browser |
| SP-13.03 | 92 | Use approved validation classifications | statistical-profiling | native reconciliation and browser |
| SP-13.04 | 93 | Document later consumer contracts | implementation, profiling contract | architect review |
| SP-13.05 | 94 | Document threats and verify boundary | profiling contract, workspace-binding | native, browser and security audit |
| SP-13.06 | 95 | Preserve privacy and local resource lifetime | profiling contract, worker-service | governance audit and browser |
| SP-13.07 | 96 | Exercise primitive, worker, browser and security tests | tests, browser fixture | workflows |
| SP-13.08 | 97 | Cover integrated user paths | profile-browser-check | both browsers |
| SP-13.09 | 98 | Correct and recheck material findings | traceability and findings | focused regression and final review |
| SP-14.01 | 99 | Conduct 17 distinct specialist-scope reviews | audit records | scope reports |
| SP-14.02 | 100 | Record reviewed evidence and dispositions | audit records | scope reports |
| SP-14.03 | 101 | Consolidate and resolve defects | traceability and findings | focused regression |
| SP-14.04 | 102 | Reverify final candidate | final acceptance report | exact-head review |
| SP-14.05 | 103 | Run all required workflows | GitHub Actions | exact-head runs |
| SP-14.06 | 104 | Compare with current main | full regression workflow | comparison artifact |
| SP-14.07 | 105 | Capture exact candidate full evidence | final acceptance report | artifact digests and checks |
| SP-14.08 | 106 | Post stable PR acceptance evidence | final acceptance report | immutable PR evidence |
| SP-14.09 | 107 | Complete implementation and contract docs | implementation, profiling contract | documentation review |
| SP-14.10 | 108 | Provide full statistical conventions | statistical conventions | reference audit |
| SP-14.11 | 109 | Explain workflows and interpretation | user guide | educator review |
| SP-14.12 | 110 | Update roadmap with honest status | roadmap | deployment review |
| SP-14.13 | 111 | Assemble final acceptance and approvals record | final acceptance report | stable evidence and external gates |

[Findings and scope exclusions](PHASE_1_7_TRACEABILITY_AND_FINDINGS.md) · [Exact-head qualification index](PHASE_1_7_FINAL_ACCEPTANCE_REPORT.md)
