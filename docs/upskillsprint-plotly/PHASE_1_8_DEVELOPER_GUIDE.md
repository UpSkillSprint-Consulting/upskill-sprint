# Phase 1.8 developer guide

Add a descriptor and a planner function together. Planners receive validated parameters, pinned readers, budget functions and checkpoints. Return deterministic output schema, output dimensions, value access and source mapping. Set explicit capacity before building expanded maps. Preserve metadata and stored encodings for unchanged fields. Derived values require a declared output type.

Implement new aggregations by reusing validated Phase 1.7 numerical conventions. Add pure-oracle tests, worker preview and commit checks, browser workflows and measured performance for the largest admitted shape. Describe the new family in the contract and version its transformation conventions when semantics change.

Future plot, SPC and analysis callers consume the new dataset via its returned immutable pin and existing analysis accessors. Use the paged lineage contract to associate source observations. Authentication and worker ownership remain responsibility of the workspace binding.
