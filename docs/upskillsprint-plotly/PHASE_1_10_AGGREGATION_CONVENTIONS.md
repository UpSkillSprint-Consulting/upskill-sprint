# Phase 1.10 aggregation conventions

Allowlisted operations cover count, valid count, sum, mean, minimum, maximum, frequency and weight totals, weighted sum and weighted mean. Aggregation consumes eligible source rows, with optional bounded grouped summaries. Binary64 inputs use exact integer-unit accumulation before rounding. Unsupported numeric range or undefined means return explicit null-with-reason outcomes. No weighted inference runs in this phase.
