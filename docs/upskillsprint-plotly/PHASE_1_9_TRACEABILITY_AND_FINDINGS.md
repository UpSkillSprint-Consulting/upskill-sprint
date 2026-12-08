# Phase 1.9 findings and dispositions

| Finding | Reviewer | Evidence and status |
| --- | --- | --- |
| VS19-01 | Reference | The pure planner needed direct checks for duplicate assignment and self-pairing. Added as blocking conditions. |
| VS19-02 | Reference | Sequence diagnostics needed an observable source-order decrease count. Worker now returns the count and an order warning. |
| VS19-03 | Independent schema and transport | A required secondary tie key can be missing on a unique primary time without introducing an ambiguous tie. Detection now groups by primary time before reporting a tie. |
| VS19-04 | Author | Numeric measurements must distinguish compatible numeric text from stored numbers. Declared numeric categories and identifiers preserve separate category semantics. |

Merge and owner approval remain separate from these engineering dispositions.
