# Phase 1.9 analytical roles

The version-1 registry defines stable role IDs for schema-driven analytical selections. Each selected ID is a column in the exact pinned dataset version. The roles use the Phase 1.5 declared type and metadata. Nothing in a role assignment changes the source column.

A quantitative column uses a declared `number` or `integer`. Identifier, nominal and ordinal metadata override an underlying numeric storage declaration for compatibility. Declared categorical levels imply nominal membership unless the column is explicitly ordinal. Text and Boolean variables support nominal roles. Canonical date, time, datetime and duration values support temporal roles. PyPlot currently distinguishes quantitative variables from categorical or identifier metadata without guessing interval or ratio from a unit or numerical values. A future consumer can use an explicit interval/ratio declaration when the registry supports it.

The table gives base maximum assignments. Defaults are optional with a minimum of zero. An analysis schema can make a role required and narrow its type, count or constraints. Assignment order is significant where multiple assignments are allowed. A column ID can occur at most once within a role. An analysis schema can prohibit the same ID across particular role pairs. Compatible missing, invalid and censored policies are selected through the analysis schema.

| Stable ID | Meaning and example | Metadata accepted | Max | Observation check |
| --- | --- | --- | ---: | --- |
| `x` | Horizontal axis, such as time or temperature | Quantitative or temporal | 32 | Consumer policies |
| `y` | Vertical axis, such as tensile strength | Quantitative | 32 | Consumer policies |
| `group` | Group observations by shift then machine | Scalar category, numeric or temporal keys | 4 | Category/cardinality context |
| `colour` | Colour by product or measured yield | Numeric, category or temporal. Continuous mode requires quantitative, ordered mode requires ordinal. | 1 | Consumer policies |
| `size` | Bubble size by inspection area | Quantitative | 1 | Nonnegative values |
| `symbol` | Different marker shapes for material grades | Categorical | 1 | Category/cardinality context |
| `facet` | Make future panels by product and plant | Categorical | 2 | Category/cardinality context |
| `facetRow` | One facet row per region | Categorical | 1 | Category/cardinality context |
| `facetColumn` | One facet column per process line | Categorical | 1 | Category/cardinality context |
| `weight` | Analytical, reliability, frequency or probability weight | Quantitative | 1 | Nonnegative weights and relevant totals |
| `frequency` | Number of transactions represented by a row | Quantitative | 1 | Nonnegative integer counts and frequency total |
| `time` | Observation timestamp for sequence intent | Temporal | 1 | Duplicate-time handling |
| `subgroup` | Lot or batch identifier | Scalar category, numeric or temporal keys | 1 | Group identity and schema-specific missing policy |
| `label` | Point label using a project or unit ID | All declared types | 1 | Consumer policies |
| `tooltip` | Additional future labels and summaries, in the selected order | All declared types | 12 | Consumer policies |
| `measurement` | A measurement such as mass, diameter or delivery time in minutes | Quantitative | 32 | Consumer policies |
| `response` | A dependent quantity such as cycle time | Quantitative | 1 | Regression excludes reuse as a predictor or covariate |
| `continuousPredictor` | Numeric predictor such as oven temperature | Quantitative | 32 | Regression excludes reuse as response or categorical predictor |
| `categoricalPredictor` | Supplier or product class predictor | Categorical | 12 | Category/cardinality context and role conflicts |
| `factor` | Categorical design setting, such as coolant type | Categorical | 8 | Category/cardinality context |
| `covariate` | Adjuster such as ambient humidity | Quantitative | 12 | Regression excludes reuse as a response or predictor |
| `order` | Numeric sequence key or timestamp, with ordered tie breakers | Quantitative, ordinal numeric or temporal | 4 | Ordering policies |
| `stage` | Before/after process state | Scalar category, numeric or temporal keys | 1 | Category/cardinality context |
| `block` | Experimental block or grouped unit | Scalar category, numeric or temporal keys | 4 | Category/cardinality context |
| `sampleSize` | Inspected units represented by a binomial row | Quantitative | 1 | Positive integer |
| `defectiveCount` | Number of units with a defect | Quantitative | 1 | Nonnegative integer at most the paired sample size in binomial mode |
| `defectCount` | Number of individual defects in the inspected area | Quantitative | 1 | Nonnegative integer |
| `exposure` | Area, distance, or operating hours | Quantitative | 1 | Strictly positive |
| `opportunity` | Number of opportunities between or within inspections | Quantitative | 1 | Positive integer |
| `eventSpacing` | An already calculated spacing or duration | Quantitative or canonical duration | 1 | Strictly positive |
| `eventTime` | Date or timestamp of a rare event | Date, datetime or time | 1 | Duplicate-time handling |
| `identifier` | Unit, transaction or observation identity to carry forward | All declared types | 4 | Consumer policies |

Compatibility distinguishes an allowed declaration, a warning and a blocking mismatch. The `evaluation` field distinguishes metadata-only, pending observation checks and an unavailable measurement-level evaluation. A role with pending checks still requires worker validation before confirmation. Group, symbol and facet estimates reflect reported cardinality. A future analytical consumer remains responsible for weighting, grouping execution, rendering and statistical model assumptions.
