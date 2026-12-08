# Phase 1.8 implementation

Transformations prepare a new in-memory dataset from one or two immutable inputs. Dataset Manager selects exact versions. The existing administrator workspace binding forwards explicit requests to the dataset worker. The output is available through the same Dataset Manager, Explorer, Validation and Statistical Profile views.

```mermaid
flowchart LR
  A[Choose source pins] --> B[Configure operation]
  B --> C[Worker validates and plans]
  C --> D[Bounded preview]
  D --> E[Confirm exact preview]
  E --> F[Stage column store and provenance]
  F --> G[Atomic registry publication]
  G --> H[Explore, validate, profile or replay]
```

The operation registry describes each supported family. Row and relational planners resolve type, order, dimensions and lineage. The expression compiler accepts a closed tree of literals, columns and calls. The worker owns preview tokens, retry outcomes, and replay recipes. See the [contract](PHASE_1_8_TRANSFORMATION_CONTRACT.md) and [execution register](PHASE_1_8_EXECUTION_REGISTER.md).
