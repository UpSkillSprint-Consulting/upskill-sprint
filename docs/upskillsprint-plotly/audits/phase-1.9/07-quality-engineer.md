# Persona 7 · Quality engineer

Reviewed directive §206 on 2026-12-07. Used the real worker’s `confirm` operation, checked the sequence and subgroup schemas, and replayed manufacturing and finance reference cases.

| Area | Evidence and disposition |
| --- | --- |
| Measurement, stage and grouping | Sequence and subgroup schemas require a numeric measurement and accept categorical stage identifiers. A subgroup selection with two lots, two stages, and one missing subgroup retained the category counts. The reject policy returned `MISSING_SUBGROUP`. Fixed-size grouping and identifier grouping are mutually exclusive. |
| Defects and defective units | The reference suite confirmed that defective units may not exceed sample size. Multiple individual defects per inspected unit remain valid. Positive sample size and exposure checks passed. |
| Sequence | Timestamp duplicates and source-order decreases matched the independent case. The worker confirmed source-order intent without reordering data. A duplicate temporal key with an unresolved required secondary key blocked confirmation. Selecting a pinned derivative produced by a real Phase 1.8 sort emitted `SORTED_SOURCE`. |
| Future SPC and capability | The contract carries measurement identity, source version, order, subgroup intent, and optional stage. Stability, rational subgrouping, measurement-system suitability, distributional assumptions and specification limits require analysis-specific evidence. |

| Finding | Severity | Observed behavior and disposition |
| --- | --- | --- |
| QE-01 · Column-ordered subgroup without an order key | Medium | Fixed subgroup size 2 with `subgroupOrder: 'column-order'` and no order variable initially returned `valid`. Fixed and independently replayed. The real worker now rejects confirmation with `SUBGROUP_ORDER_REQUIRED`. |
| QE-02 · Duplicate numeric order silently accepted | Medium | A sequence with order values `[1, 1, 2]`, column order, and ascending direction initially returned no warning. Fixed and independently replayed. The real worker now reports `DUPLICATE_ORDER_KEYS`, preserving the consumer’s ability to review tie ordering. |
| QE-03 · Missing subgroup and unresolved time were counts only | Low | Exclude-and-report identified one missing subgroup and the time role identified one unresolved regional date. Fixed and independently replayed. The real worker now emits `MISSING_SUBGROUP_EXCLUDED` and `TIME_UNRESOLVED` while retaining the corresponding counts. |

**Disposition.** Core count, exposure, temporal and subgroup diagnostics were independently verified. The three findings closed after worker replay. SPC and capability qualification remains with the future analysis consumers. See the [reference verification](../../PHASE_1_9_REFERENCE_VALIDATION.md).
