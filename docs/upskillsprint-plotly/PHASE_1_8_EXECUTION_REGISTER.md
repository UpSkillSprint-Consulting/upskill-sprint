# Phase 1.8 execution register

Branch `feature/pyplot-phase-1-8` begins at main `4976c5b7de902de47dee44d33c6c4b4e88db205c`. PRs #440 through #445 were confirmed merged through GitHub. The working tree was clean before branch creation. Native baseline passed 409 tests with zero failures or skips. A separate export of current main runs the full baseline. Hosted acceptance will repeat it on Linux at the exact candidate and current main.

| Package | Directive sections | Acceptance area | State |
| --- | --- | --- | --- |
| TR-01 | 9–16 | Worker execution and strict operation contracts | In progress |
| TR-02 | 17–23 | Typed compound filtering | Not verified |
| TR-03 | 24–28 | Stable order and ranking | Not verified |
| TR-04 | 29–32 | Schema and conversions | Not verified |
| TR-05 | 33–43 | Bounded calculated expressions | Not verified |
| TR-06 | 44–51 | Explicit missing treatment | Not verified |
| TR-07 | 52–57 | Recoding and encoding | Not verified |
| TR-08 | 58–65 | Numerical and ordered transforms | Not verified |
| TR-09 | 66–72 | Bounded reshaping | Not verified |
| TR-10 | 73–86 | Composite joins and append | Not verified |
| TR-11 | 87–93 | Grouped summaries | Not verified |
| TR-12 | 94–101 | Lineage and replay | Not verified |
| TR-13 | 102–114 | Integrated wizard and preview | Not verified |
| TR-14 | 115–128 | Worker and measured resource controls | Not verified |
| TR-15 | 129–137 | Independent reference | In progress |
| TR-16 | 138–150 | Security, integration and regression | Not verified |
| TR-17 | 151–198 | Audits, records and qualification | In progress |

A fresh dataset is the output identity. Source pins and selected observation order are recorded as lineage. Explicit fit parameters are in this phase. Fitting a distribution, modeling time series and workspace persistence keep their roadmap boundaries. Keep production access and the disabled production import gate in effect. Human review, owner acceptance and merge remain separate.

## Implementation checkpoint

The transformation service, wizard, native reference, browser journey and benchmark are on the dedicated branch. Focused review corrected the findings linked below. The native combined run passed 517 tests before the added shared-buffer test. The initial local benchmark completed all five shapes in both engines. The expanded benchmark adds stage timings and repetitions. Exact-head hosted qualification and comparison against current main are required for acceptance.

The [requirements trace](PHASE_1_8_REQUIREMENTS_TRACE.md) links each numbered source requirement to the implementation and verification layer. See the [findings](PHASE_1_8_TRACEABILITY_AND_FINDINGS.md) and [specialist records](audits/phase-1.8/).

## Implementation checkpoint

The transformation service, wizard, native reference, browser journey and benchmark are on the dedicated branch. Focused review corrected the findings linked below. The native combined run passed 517 tests before the added shared-buffer test. The initial local benchmark completed all five shapes in both engines. The expanded benchmark adds stage timings and repetitions. Exact-head hosted qualification and comparison against current main are required for acceptance.

The [requirements trace](PHASE_1_8_REQUIREMENTS_TRACE.md) links each numbered source requirement to the implementation and verification layer. See the [findings](PHASE_1_8_TRACEABILITY_AND_FINDINGS.md) and [specialist records](audits/phase-1.8/).
