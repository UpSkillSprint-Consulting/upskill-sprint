# Phase 1.5 findings and traceability

The [execution register](PHASE_1_5_EXECUTION_REGISTER.md) maps requirements to verification. Independent reviewers exercised the uncommitted checkout based on `f7ed5a1ee5e4d4348727ac230550cbaba98e8e13` and supplied the findings below. The exact reviewed landing candidate and final verification are recorded on the PR.

| Finding | Severity | Reproduction and impact | Remediation in candidate |
| --- | --- | --- | --- |
| TV-A01 | High | Temporal metadata revision, followed by duplication, could reinterpret raw scalars under the new declaration. | Retain physical type with the store across revisions and duplicates. Render and search by physical temporal type. |
| TV-A02 | High | Temporal-origin values could enter a numerical projection. Some new classifier results displaced legacy error precedence. | Require numerical measurements and preserve strict blank/invalid policy. Audit pinned exclusion reasons and rerun seeded row/column parity. |
| TV-A03 | Medium | An all-missing large column was supported by a sample alone. | Add exact all-missing status to the full column report. Keep sampled completeness separate. |
| TV-A04 | Medium | Operator-like category labels could be misreported as censoring. | Apply exact category declarations ahead of explicit operator recognition. Retain typed labels and unused counts. |
| TV-A05 | Medium | Distinct signed-zero detection policies collided under JSON cache serialization. | Add signed-zero identity to policy keys and verify cache results against both inputs. |
| TV-A06 | Medium | Scientific floating magnitudes and leading-zero text had unclear inference edges. | Accept supported scientific magnitudes and preserve leading-zero lexemes. Verify against independent finite vectors. |
| TV-A07 | High | A censor token beyond the sampled import preview could remain unexplained by source validation. | Share bound recognition with whole-source validation. For typed numeric ingestion, explain mixed storage and a later metadata-only declaration. Qualify preserved late bounds on the fixture-only worker. |
| TV-A08 | Medium | Changing the filter during detail retrieval could pair stale data and a continuation with the new filter. | Disable the filter during a worker request and clear old rows and continuation on scope changes. |
| TV-A09 | Medium | The compact grid CSS hid detail explanations and bounds lacked direction for non-detect tokens. | Wrap observation details and name the bound direction. Verify text, keyboard and responsive behavior. |
| TV-A10 | High | Legacy browser assertions selected the new validation tables, and one broad numeric parity comparison changed. | Scope legacy selectors to the existing grid, exercise new validation UI and preserve legacy projection behavior. Re-run browser smoke and native regressions. |
| TV-A11 | Low | Policy normalization initially depended on a circular dataset error import. | Move DataError to a shared module while preserving the canonical dataset re-export. |
| TV-A12 | Medium | The fixture-enabled typed importer accepted a nonzero lexeme as zero on underflow and could round an unsafe integer. | Reject underflow and unsafe lexical integers, and prompt for text or mixed storage for leading-zero tokens. Preserve literal signed zero. |
| TV-A13 | Low | Registration retry identity could conflate signed-zero threshold changes. | Compare thresholds with Object.is for both dataset and column policies. |
| TV-A14 | Medium | Keyboard focus fell to the page or a hidden control on cancellation and when a column-page button disappeared. | Keep Cancel reachable while work runs, restore focus when it finishes, and transfer focus to a visible pager when the current button disappears. |

P3-01 and P3-12 are addressed by TV-03 and TV-05. Exact-hash closure is recorded after CI. Pre-existing GitHub baseline failures are governed by the current-main comparator. Unavailable human, live accessibility and independent production security approvals are recorded separately.
