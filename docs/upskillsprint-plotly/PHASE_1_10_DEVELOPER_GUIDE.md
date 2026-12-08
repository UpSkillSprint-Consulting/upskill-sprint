# Phase 1.10 developer guide

Register new schema roles using the selector registry. Add permitted output kinds in the shared adapter registry. Invoke plan and prepare through the authorized workspace API. Iterate each output by following `nextOffset`, respecting column boundaries, and use the exact same handle for all pages. Use `structureRef` to resolve shared metadata. Release handles on navigation or failure. Downstream inference belongs to later analytical consumers.
