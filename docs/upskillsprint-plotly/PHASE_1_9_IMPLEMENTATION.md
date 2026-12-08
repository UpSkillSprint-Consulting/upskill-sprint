# Phase 1.9 implementation

The Variable Selector edits an analysis-specific draft, validates it against exact dataset metadata, and confirms an immutable role assignment and pairing intent. The existing registry resolves both original and derived versions. The authorized workspace worker computes bounded eligibility diagnostics. The selector returns no analytical vectors.

```mermaid
flowchart LR
  A[Dataset Manager or a local pin] --> B[Variable Selector]
  C[Versioned schema and roles] --> B
  B --> D[Authorized workspace binding]
  D --> E[Worker validates immutable pin]
  E --> F[Pair plan and bounded eligibility]
  F --> B
  B --> G[Confirmed configuration for a future consumer]
```

The role registry supplies capabilities; the contract canonicalizes requests; the pairing planner is independent of observation data; the eligibility scanner applies Phase 1.5 policies to aligned source rows. The renderer is reusable and receives an authorization-gated facade. A future analytical consumer can use the exact pin, arrays of column IDs and declarative policies through the Phase 1.10 provider.

[Selector contract](PHASE_1_9_SELECTOR_CONTRACT.md) · [Role registry](PHASE_1_9_ROLE_REGISTRY.md) · [Execution register](PHASE_1_9_EXECUTION_REGISTER.md)
