# Lineage and reproducibility

A transform registers a new dataset and stable IDs. The original dataset, its prior versions, and its analytics pins remain available during the workspace session. Source references supply the original row and column identities. Compact source indices represent individual rows. Grouped and pivoted output uses member offsets. Stacks add the contributing source column per row.

A two-source result has two dependency edges. Ordinary manager or worker deletion checks both edges and rejects deletion while any dependent exists. Existing identity duplicates and linked replacements retain their provenance representation.

The worker retains operation and algorithm versions, exact input pins, result dimensions, canonical parameters, execution policy, warnings, resource outcome and operation time. Replay uses the same immutable inputs after a fresh preview. Generated IDs and timestamps differ. Comparable values, ordering, shape and source mappings are deterministic under the same versions and options. Recipe literals stay in the authorized temporary workspace. Use the parent link in Transformation History to return to the pinned source.
