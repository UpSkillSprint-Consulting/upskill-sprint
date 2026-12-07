# Phase 1.6 findings

Independent AI review contexts considered the implementation worktree based on `727a7147a04118d34398b3af5893b0bbf029b020`. Each scope records methods, inspected files and findings. The exact remediation commits and final verification are linked in the pull request evidence. The [execution register](PHASE_1_6_EXECUTION_REGISTER.md) records requirements and acceptance.

| ID | Severity | Reproduction and impact | Remediation |
| --- | --- | --- | --- |
| DM-A01 | High | A cancelled read after committing a selection could leave the worker and displayed pin inconsistent. | Stage list/details/schema together and reconcile after committed selection. |
| DM-A02 | Medium | A failed schema page fetch advanced the next request by an extra page. | Commit offsets only after a successful response. |
| DM-A03 | Medium | Refreshing a historical summary detached a focused version button. | Restore version-button focus by version key, and restore dialog and pager focus. |
| DM-A04 | Medium | Compacted list names prevented searches on trailing text and equal names were ambiguous in confirmations. | Keep bounded full list names, distinguish matching names by ID, and include an ID in confirmation. |
| DM-A05 | High | Invalidating navigation reset the queue and could collide with an admitted single-flight request on reauthorization. | Preserve the serialization tail and reject results and queued work across generations. |
| DM-A06 | Medium | Late successful read replies could publish after cancellation. | Discard cancelled management reads and preserve acknowledged mutations. |
| DM-A07 | Medium | Historical validation replaced the latest version's exact-validation badge. | Keep separate bounded current and historical evidence slots. |
| DM-A08 | Medium | Replacement failed to report unit, role, allowlist and policy differences or both dependency protections. | Compare declared schema and policies and explain both deletion-protected links. |
| DM-A09 | Medium | Tracked storage recalculated dictionary text sizes on repeated detail reads. | Reuse an immutable dictionary-size cache and compute dataset storage once per detail response. |
| DM-A10 | Low | Generic source provenance could look like a shared-storage relation in the details view. | Display provenance and verified shared-storage relationships separately. |
| DM-A11 | High | Registering a sample while editing could clear an unsaved observation. | Guard the sample and selection actions, and defer activation from external refresh until the user saves or discards the draft. |
| DM-A12 | High | A new draft entered during a slow metadata request could still disappear at the moment of adoption. | Recheck the editor after the last asynchronous read, retain the current view while a draft is dirty, and reconcile after save or discard. |

All reported issues have candidate fixes and focused verification. Live screen-reader coverage is unavailable. Exact-head hosted results and independent human approval remain separate.
