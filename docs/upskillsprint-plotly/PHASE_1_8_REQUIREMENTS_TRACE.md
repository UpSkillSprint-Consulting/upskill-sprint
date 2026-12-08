# Phase 1.8 requirements trace

Each row maps a numbered requirement to its engineering surface and evidence. Tests and audits qualify the immutable candidate only after the PR evidence is published. Directive sections 1–8 govern the branch and baseline. Sections 189–198 govern release dispositions and interruption recovery.

| Requirement | Source | Acceptance | Implementation | Primary evidence |
| --- | --- | --- | --- | --- |
| TR-01.01 | §9 | Architectural objective | contract, transformation-service, dataset | native lifecycle |
| TR-01.02 | §10 | Required architectural flow | contract, transformation-service, dataset | native lifecycle |
| TR-01.03 | §11 | Non-destructive transformation invariant | contract, transformation-service, dataset | native lifecycle |
| TR-01.04 | §12 | Transformation specification contract | contract, transformation-service, dataset | native lifecycle |
| TR-01.05 | §13 | Transformation service API | contract, transformation-service, dataset | native lifecycle |
| TR-01.06 | §14 | Operation descriptor registry | contract, transformation-service, dataset | native lifecycle |
| TR-01.07 | §15 | Transformation planning | contract, transformation-service, dataset | native lifecycle |
| TR-01.08 | §16 | Transformation result contract | contract, transformation-service, dataset | native lifecycle |
| TR-02.01 | §17 | Basic filtering | transform-rows, transform-expression | worker reference and browser |
| TR-02.02 | §18 | Text filtering | transform-rows, transform-expression | worker reference and browser |
| TR-02.03 | §19 | Compound filtering | transform-rows, transform-expression | worker reference and browser |
| TR-02.04 | §20 | Missing-value logic | transform-rows, transform-expression | worker reference and browser |
| TR-02.05 | §21 | Filter preview | transform-rows, transform-expression | worker reference and browser |
| TR-02.06 | §22 | Row identity and ordering | transform-rows, transform-expression | worker reference and browser |
| TR-02.07 | §23 | Filtering acceptance example | transform-rows, transform-expression | worker reference and browser |
| TR-03.01 | §24 | Multi-column sorting | transform-rows, transform-view | rank/order reference and browser |
| TR-03.02 | §25 | Stable sorting | transform-rows, transform-view | rank/order reference and browser |
| TR-03.03 | §26 | Sorting semantics | transform-rows, transform-view | rank/order reference and browser |
| TR-03.04 | §27 | Observation sequence protection | transform-rows, transform-view | rank/order reference and browser |
| TR-03.05 | §28 | Rank and sequence columns | transform-rows, transform-view | rank/order reference and browser |
| TR-04.01 | §29 | Column selection | transform-rows, column-store | native, reference and benchmark |
| TR-04.02 | §30 | Stable column identity | transform-rows, column-store | native, reference and benchmark |
| TR-04.03 | §31 | Column metadata | transform-rows, column-store | native, reference and benchmark |
| TR-04.04 | §32 | Type conversion | transform-rows, column-store | native, reference and benchmark |
| TR-05.01 | §33 | Expression architecture | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.02 | §34 | Arithmetic operations | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.03 | §35 | Mathematical functions | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.04 | §36 | Logical functions | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.05 | §37 | Text functions | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.06 | §38 | Temporal functions | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.07 | §39 | Expression example | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.08 | §40 | Numerical domain protection | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.09 | §41 | Expression resource controls | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.10 | §42 | Calculated column interface | transform-expression, transform-view | defensive argument tests and reference |
| TR-05.11 | §43 | Calculated column acceptance example | transform-expression, transform-view | defensive argument tests and reference |
| TR-06.01 | §44 | Classification requirements | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.02 | §45 | Missing-row removal | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.03 | §46 | Constant replacement | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.04 | §47 | Statistical replacement | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.05 | §48 | Ordered replacement | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.06 | §49 | Imputation indicators | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.07 | §50 | Statistical warnings | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-06.08 | §51 | Censored-data protection | transform-relational, transform-rows | typed imputation worker tests and reference |
| TR-07.01 | §52 | Value mapping | transform-rows | reference and benchmark |
| TR-07.02 | §53 | Range recoding | transform-rows | reference and benchmark |
| TR-07.03 | §54 | Conditional recoding | transform-rows | reference and benchmark |
| TR-07.04 | §55 | Category management | transform-rows | reference and benchmark |
| TR-07.05 | §56 | Binning | transform-rows | reference and benchmark |
| TR-07.06 | §57 | Encoding | transform-rows | reference and benchmark |
| TR-08.01 | §58 | Statistical standardization | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.02 | §59 | Min-max scaling | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.03 | §60 | Robust scaling | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.04 | §61 | Mathematical transformations | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.05 | §62 | Box-Cox transformation | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.06 | §63 | Yeo-Johnson transformation | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.07 | §64 | Ordered transformations | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-08.08 | §65 | Standardization acceptance example | transform-rows, profile-numeric, profile-binary | R and analytic verification |
| TR-09.01 | §66 | Stack columns | transform-relational | R, browser round-trip and benchmark |
| TR-09.02 | §67 | Stack lineage | transform-relational | R, browser round-trip and benchmark |
| TR-09.03 | §68 | Unstack columns | transform-relational | R, browser round-trip and benchmark |
| TR-09.04 | §69 | Pivot | transform-relational | R, browser round-trip and benchmark |
| TR-09.05 | §70 | Unpivot | transform-relational | R, browser round-trip and benchmark |
| TR-09.06 | §71 | Reshaping resource estimation | transform-relational | R, browser round-trip and benchmark |
| TR-09.07 | §72 | Reshaping acceptance | transform-relational | R, browser round-trip and benchmark |
| TR-10.01 | §73 | Join architecture | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.02 | §74 | Join types | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.03 | §75 | Key selection | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.04 | §76 | Join key semantics | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.05 | §77 | Join cardinality | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.06 | §78 | Many-to-many safeguards | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.07 | §79 | Join output schema | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.08 | §80 | Join ordering | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.09 | §81 | Join lineage | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.10 | §82 | Join acceptance example | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.11 | §83 | Append datasets | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.12 | §84 | Append compatibility | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.13 | §85 | Append provenance | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-10.14 | §86 | Horizontal combination | transform-relational, dataset | R and SQLite, browser, dependency rejection |
| TR-11.01 | §87 | Grouping engine | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.02 | §88 | Aggregation functions | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.03 | §89 | Grouped aggregation semantics | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.04 | §90 | Aggregation output | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.05 | §91 | Group ordering | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.06 | §92 | Grouped summary acceptance example | transform-relational, profile-numeric | grouped reference and browser |
| TR-11.07 | §93 | Group lineage | transform-relational, profile-numeric | grouped reference and browser |
| TR-12.01 | §94 | Transformation lineage architecture | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.02 | §95 | Transformation history | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.03 | §96 | Recipe representation | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.04 | §97 | Transformation replay | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.05 | §98 | Transformation history interface | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.06 | §99 | Undo and non-destructive recovery | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.07 | §100 | Dependency protection | dataset, transformation-service, transform-view | native, reference and browser |
| TR-12.08 | §101 | Lineage resource management | dataset, transformation-service, transform-view | native, reference and browser |
| TR-13.01 | §102 | Workspace integration | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.02 | §103 | Transformation categories | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.03 | §104 | Wizard workflow | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.04 | §105 | Source selection | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.05 | §106 | Variable selection | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.06 | §107 | Preview interface | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.07 | §108 | Before-and-after comparison | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.08 | §109 | Transformation impact warnings | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.09 | §110 | Output naming | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.10 | §111 | Completion interface | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.11 | §112 | Loading, cancellation and errors | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.12 | §113 | Accessibility | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-13.13 | §114 | Visual design | index, transform-view, managed-dataset-views | real browser and structured reviewer |
| TR-14.01 | §115 | Worker ownership | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.02 | §116 | Authorization lifecycle | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.03 | §117 | Cancellation | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.04 | §118 | Atomic commit | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.05 | §119 | Preview and execution consistency | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.06 | §120 | Resource accounting | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.07 | §121 | Resource preflight | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.08 | §122 | Storage efficiency | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.09 | §123 | Cache management | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.10 | §124 | Benchmark dataset sizes | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.11 | §125 | Benchmark workloads | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.12 | §126 | Benchmark metrics | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.13 | §127 | Performance acceptance thresholds | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-14.14 | §128 | Browser qualification | worker-client, transformation-service, benchmark | worker cancellation and five shapes |
| TR-15.01 | §129 | Independent verification objective | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.02 | §130 | Reference generation | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.03 | §131 | Exact versus numerical comparisons | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.04 | §132 | Reference conventions | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.05 | §133 | Required reference datasets | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.06 | §134 | Adversarial reference cases | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.07 | §135 | Property-based testing | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.08 | §136 | Metamorphic testing | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-15.09 | §137 | Reference acceptance | generate.R, SQLite verifier, reference adapter | reproducible R fixture and independent checks |
| TR-16.01 | §138 | Security threat model | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.02 | §139 | Expression security | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.03 | §140 | UI security | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.04 | §141 | Privacy | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.05 | §142 | Dataset Manager integration | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.06 | §143 | Data Explorer integration | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.07 | §144 | Type Validation integration | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.08 | §145 | Statistical Profiler integration | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.09 | §146 | Future analytical consumer contract | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.10 | §147 | End-to-end browser journeys | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.11 | §148 | Failure injection | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.12 | §149 | Full regression coverage | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-16.13 | §150 | Existing CI workflows | workspace-operations, session, native, browser fixtures | defensive tests, existing authorization, exact-head actions |
| TR-17.01 | §151 | Audit requirements | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.02 | §152 | Persona 1 — Software Architect | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.03 | §153 | Persona 2 — Frontend Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.04 | §154 | Persona 3 — Backend and Database Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.05 | §155 | Persona 4 — Data Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.06 | §156 | Persona 5 — Data Scientist | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.07 | §157 | Persona 6 — Applied Statistician | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.08 | §158 | Persona 7 — Quality Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.09 | §159 | Persona 8 — UI/UX Designer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.10 | §160 | Persona 9 — Accessibility Specialist | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.11 | §161 | Persona 10 — Cybersecurity Specialist | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.12 | §162 | Persona 11 — Privacy and Governance Specialist | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.13 | §163 | Persona 12 — Performance Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.14 | §164 | Persona 13 — QA Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.15 | §165 | Persona 14 — Educational Technology Specialist | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.16 | §166 | Persona 15 — Deployment Engineer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.17 | §167 | Persona 16 — Maintainability Reviewer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.18 | §168 | Persona 17 — End-user Workflow Reviewer | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.19 | §169 | Findings classification | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.20 | §170 | Automatic remediation | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.21 | §171 | Required documentation | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.22 | §172 | Execution register | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.23 | §173 | Requirement lifecycle | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.24 | §174 | Transformation conventions documentation | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.25 | §175 | Developer guide | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.26 | §176 | User guide | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.27 | §177 | Final candidate freeze | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.28 | §178 | Exact-head CI | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.29 | §179 | Current-main regression comparison | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.30 | §180 | Artifact verification | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.31 | §181 | Final browser preview | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.32 | §182 | Final audit reconciliation | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.33 | §183 | Roadmap update | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.34 | §184 | Stable acceptance evidence | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.35 | §185 | Final disposition | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.36 | §186 | Final delivery report | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.37 | §187 | Required transformation coverage matrix | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.38 | §188 | Required performance matrix | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.39 | §189 | Required audit matrix | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.40 | §190 | External approvals | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.41 | §191 | Persistent execution state | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.42 | §192 | Resume behavior | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.43 | §193 | CI failure behavior | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.44 | §194 | Audit failure behavior | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.45 | §195 | Performance failure behavior | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.46 | §196 | Definition of done | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.47 | §197 | Explicitly out-of-scope later phases | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
| TR-17.48 | §198 | Final instruction | review records, roadmap, execution and acceptance reports | independent and structured passes, exact-head evidence |
