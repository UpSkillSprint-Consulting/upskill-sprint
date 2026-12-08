# Persona 6 · Applied statistician

Reviewed directive §205 on 2026-12-07. R recomputed pairing with Cartesian products, positional matching, and combinations. It independently computed eligibility by reducing aligned observation-state vectors and applied numeric role rules to synthetic values. SQLite cross-checked ordering and row masks through joins and grouped exclusions. The worker then validated the same synthetic inputs as registered datasets.

| Area | Evidence and disposition |
| --- | --- |
| Measurement levels | Schema tests passed for numeric versus categorical assignments, declared ordinal levels, identifiers, temporal variables, and admissible event spacing. Physical types and measurement-level declarations both affect compatibility. |
| Pairing and missingness | 59 pairing cases and 18 eligibility cases matched the reference, including ordered custom pairs, duplicate and limit rejects, listwise versus pairwise completeness, censoring, unresolved conversions, and companion fields. SQLite passed 2,159 independently calculated comparisons. |
| Frequency and weight | Inline worker replay rejected `0.5` under frequency weighting and accepted it under analytical weighting. Zero values remained visible in both diagnostics. The reference cases independently caught negative and fractional frequencies and negative analytical weights. |
| Count and exposure | Independently replayed zero sample size, excessive defective count, negative defect count, nonpositive exposure, and allowable individual defect counts above inspected units. The underlying paired values came from the same source row. |
| Temporal order | Independent finance case found one repeated time and one source-order decrease. The worker returned matching counts and both warnings. |

**AS-01 · Advisory · Open for future consumers.** The selector validates supported basic weight constraints and records the requested interpretation. It leaves design-based variance, probability weighting conventions, model assumptions, imputation, and the suitability of comparisons using different pairwise samples to the consuming analysis. Bounded diagnostics also leave inference and full provider qualification outside review scope.

**Disposition.** Representative statistical selection rules and independent exact fixture comparisons passed. The separate quality review records additional sequence warnings. See the [reference verification and commands](../../PHASE_1_9_REFERENCE_VALIDATION.md).
