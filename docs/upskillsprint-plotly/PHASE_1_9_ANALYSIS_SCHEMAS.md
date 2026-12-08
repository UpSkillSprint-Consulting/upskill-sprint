# Phase 1.9 analysis schemas

These schemas exercise the common selection contract. Each is a minimal consumer specification for a future analysis. The selector gathers and validates metadata and bounded observation diagnostics.

| Analysis ID | Required | Optional | Pairing and rules |
| --- | --- | --- | --- |
| `scatter` | X, Y | Group, colour, size, symbol, facet, facet row/column, label, tooltip | One-to-one, one-to-many, many-to-one, all combinations, corresponding, custom. X and Y are distinct. Colour intent narrows compatible declarations. |
| `histogram` | Measurement | Group, frequency | Univariate. Source-aligned frequency is a nonnegative integer. |
| `box-plot` | Measurement | Category (factor), group, facet, facet row/column | Univariate. Group assignment is optional. |
| `correlation` | At least two measurements | None | Symmetric pairing and pairwise or listwise completeness intent. |
| `regression` | One response and at least one continuous or categorical predictor | Weight, identifier, covariate | Unpaired role configuration. The response cannot also serve as a predictor or a covariate. Weighting has its own type and data checks. |
| `sequence` | One measurement | Order, observation time, stage | Source/derived order or an explicit column policy. Duplicate time can require a secondary order. |
| `subgroup` | One measurement and valid subgroup intent | Subgroup, order, stage | Explicit subgroup identifier or fixed-size intent. Grouping is an input to later statistical calculations. |
| `count-exposure` | Defect count and exposure or opportunity count | Group, order | Positive exposure or integer opportunities. Individual defect counts can exceed sample size. |
| `binomial` | Defective count and sample size | Group, order | Defective units must fall between zero and the row's sample size. |
| `rare-event` | Event spacing, event time or opportunity count | Order, stage | Intervals and timestamps are separate inputs. |
| `factor-measurement` | Measurement and factor | Block, covariate, identifier | Factor metadata and measurement are checked independently. |

Every schema accepts explicit incomplete-row exclusion, listwise completeness, rejection, and a prepared-dataset intent. Scatter and correlation also allow pairwise completeness. Histogram allows the preserve-missing intent. Invalid and censored handling is explicit. User choices travel with a canonical selection and the dataset/schema version. A mode does not modify observations.

## Registering another consumer

Add or use an immutable role descriptor and register a schema with an ID, version, title and configured roles in `variable-schemas.mjs`. Use stable role IDs and a consumer-specific label for display aliases. Record cardinality, constraints, permitted missing policies, pairing options and cross-role rules. Add an allowlisted worker evaluator when a new cross-role check needs source values. Code and test the migration policy for any semantic schema version change.

Use the same selector component and existing authorized worker API. Receive the confirmed serialized selection with its pinned dataset and schema IDs. Later data-provider work can execute the selected alignment and obtain observations by pin. Existing versioned selections can be restored and revalidated against their exact schema. Add tests for permitted and rejected declarations, all conditional branches, valid and invalid restoration, and the browser interaction for any new role or control.
