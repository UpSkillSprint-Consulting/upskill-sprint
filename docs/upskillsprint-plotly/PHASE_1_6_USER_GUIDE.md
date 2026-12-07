# Manage datasets in PyPlot

Open **Datasets** in the administrator workspace. Load a synthetic sample, or view the Import Wizard. Production source imports are disabled. The workspace is temporary. It clears after access loss, account changes or page closure.

Select a dataset by name. Duplicate names display their own identifiers. Search by name or source type and sort using the table controls. The active version appears beside its dataset. Open **Data Explorer** or **Data validation** from the details area. You can see the selected version's source, schema, validation evidence, history and lineage. Use **Version history** to inspect an older read-only version or **Open current version** to resume editing.

- **Rename dataset** keeps source values and IDs. It records a metadata revision.
- **Duplicate selected version** makes a separate dataset with a link to the source version. Changes to the duplicate stay separate.
- **Create linked replacement** takes its data from a different registered dataset. Review the source, dimensions and schema changes before confirming. The successor receives new IDs; both earlier datasets and pinned versions remain. Either linked parent stays protected from deletion while the successor exists.
- **Review deletion** displays affected versions, linked datasets and resource implications. A dataset with dependents cannot be deleted. If you delete the active dataset, the earliest remaining registered dataset becomes active.

Tracked storage estimates retained arrays and shared buffers. Logical cells count toward workspace limits for every dataset, including copies. Validation counts show earlier checks for the selected version. Run validation again when you want fresh exact counts. Use Cancel to interrupt a read or an operation that has not reached its commit. Save or discard a pending cell edit before changing dataset selection.
