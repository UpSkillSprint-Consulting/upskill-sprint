# Serialization and restoration

The UTF-16 serialization ceiling is 65,536 units. A canonical JSON envelope has format `pyplot-variable-selection`, a versioned specification, and the validation status and schema version. Schema order determines canonical role property order. Meaningful assignment and custom pair order remain intact. Restoration verifies all references and runs current policies before presenting an editable draft.

Restoration never substitutes the latest version, searches by a matching display name or mutates a confirmed selection. Unsupported versions, absent datasets, missing columns, changed metadata and invalid policies return actionable outcomes. Explicit remapping can confirm retained IDs within the same dataset or apply user-supplied column mappings. Acknowledgement and revalidation are necessary for changed type or unit. Configuration text remains in the current workspace or in a copy deliberately made by the user.
