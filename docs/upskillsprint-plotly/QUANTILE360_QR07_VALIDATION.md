# Quantile360 QR07 validation

The first QR07 slice creates holdouts from stable eligible worksheet row IDs. It supports explicit test membership, seeded random holdout, selected test groups, and an ordered cutoff with an optional gap. The partition retains worksheet row order. Typed group values stay separate, all rows in a group stay together, and equal timestamps always land in the same partition.

Scoring compares the model's test pinball loss to an empirical quantile computed only from training responses. It returns strict and inclusive coverage and the tie count. Improvement is unavailable when baseline loss is zero.

This slice is internal. The next integration must build transforms and categorical encodings on training rows, map them to test rows with explicit unseen-level handling, and wire validation results to the worker and Results. Cross-validation, subgroup reporting and tuning also remain open.
