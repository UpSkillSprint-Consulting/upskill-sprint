# Phase 1.9 findings and dispositions

| Finding | Reviewer | Evidence and status |
| --- | --- | --- |
| VS19-01 | Reference | The pure planner needed direct checks for duplicate assignment and self-pairing. Added as blocking conditions. |
| VS19-02 | Reference | Sequence diagnostics needed an observable source-order decrease count. Worker now returns the count and an order warning. |
| VS19-03 | Independent schema and transport | A required secondary tie key can be missing on a unique primary time without introducing an ambiguous tie. Detection now groups by primary time before reporting a tie. |
| VS19-04 | Author | Numeric measurements must distinguish compatible numeric text from stored numbers. Declared numeric categories and identifiers preserve separate category semantics. |
| VS19-05 | Backend and Data Engineering | One-to-many lineage appeared as an absent origin. Remap identifies the ambiguity and requires an explicit destination. Missing pinned sources can recover only through explicit assignments and metadata acknowledgment. |
| VS19-06 | Quality Engineering | A fixed subgroup with column-order intent needed a selected order key. Confirmation now blocks until the configuration supplies one. Independent worker replay passed. |
| VS19-07 | Quality Engineering | Sequence and subgroup diagnostics missed numeric ordering ties, unresolved timestamps, missing subgroup keys and explicit sort provenance. Worker checks and warnings now expose each condition. Independent worker replay passed against a real Phase 1.8 sort. |
| VS19-08 | Frontend and accessibility | The category filter excluded numeric-coded categories and mobile diagnostic tables compressed headings. The filter now uses measurement levels and diagnostic tables use focusable internal overflow. Chromium and WebKit replay passed. |
| VS19-09 | Predecessor qualification | Closing a fixture-driven workspace could leave an active selector request awaiting cancellation acknowledgement. Workspace closure now exposes the existing navigation drain so the Dataset Manager benchmark waits before issuing deletion. Existing benchmark limits and cleanup checks still apply. |

Merge and owner approval remain separate from these engineering dispositions.
