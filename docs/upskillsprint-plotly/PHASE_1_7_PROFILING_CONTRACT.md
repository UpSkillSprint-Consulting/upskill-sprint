# Phase 1.7 profiling contract

`api.statisticalProfile(request, {signal, onProgress})` uses the existing workspace message allowlist. Requests contain `datasetId` and integer `version`. Optional `schemaVersion` and `validationVersion` must agree with the pinned dataset. `selection` defaults to all source rows and accepts only a zero-based, half-open `{start,end}` interval. Sorting and filtering the Explorer changes its displayed view independently of this source selection. IDs stay stable for each snapshot.

| Kind | Column selection | Result |
| --- | --- | --- |
| `overview` | None | Row and cell counts, type distribution, missing/invalid/constant/complete column counts and cell proportions |
| `column` | One to four distinct existing IDs | Per-column format, policy flags, validation counts and fractions, eligible and excluded counts, and typed detail |
| `pair` | Two distinct numeric measurements | Covariance and correlation, shared row totals and mutually exclusive exclusion tallies |
| `duplicates` | One to four distinct existing IDs | Exact typed tuple distinct count, repeated groups, rows in those groups, and repetitions past the first row per group |

Options include `detail` of `summary` or `distribution`, up to 24 sorted unique probabilities in [0, 1], `bins` of 1–80 or automatic, and explicit `ratioScale` acknowledgement. The response includes dataset/schema/validation/algorithm versions, kind, source interval, method metadata, duration and cache status. Scalars are `{value}` or `{value:null, reason}`. JSON transport preserves those fields, and the worker structured clone preserves signed zero. Unavailable exact category or tuple counts are explicitly labeled.

The worker checks cancellation at task start, scan checkpoints and on either side of each native sort. Native sorts run synchronously inside the worker. Progress reports validated cells during the scan, and final ordering may continue after the scan reaches its total. The client ignores obsolete completions on pin, request, or access changes.

## Defensive design

The existing role check gates each operation, and access denial, sign-out or page exit closes the worker. Workspace identity is isolated by worker lifetime. The view clears its derived values when the pin or role changes. Source rows and computed labels remain in that worker and the authorized result DOM, with no new persistence, analytics or outbound request. Derived frequencies, extrema and bounded category prefixes can disclose values to the authorized operator and should be treated like the source dataset. Category and column labels use text nodes. The worker rejects malformed options, foreign IDs and invalid ranges before profiling.

Read work is restricted by the existing registry row, cell and string limits. Results cap at 128,000 serialized UTF-16 units; the LRU retains at most eight entries and 384,000 units. Count work caps at 20,000 keys and 262,144 held text units; a tuple can include up to 16,384 input string units. Category labels returned to the UI cap at 128 UTF-16 units. The service invalidates relevant cache entries following mutations, and worker teardown discards all entries. Cancelled computations publish no entries.
