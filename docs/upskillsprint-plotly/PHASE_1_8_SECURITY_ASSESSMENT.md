# Transformation security and privacy

| Threat | Control |
| --- | --- |
| Unauthorized use, stale identity or cross-workspace pins | Existing per-operation authorization and one-workspace worker. Pins resolve in the worker. Access loss clears the view and revokes the worker under the established session policy. |
| Forged or stale preview, repeated commit | Worker-owned token bound to exact canonical inputs. Source mutation invalidates affected previews. Stable request key reconciles retries without registering another dataset. |
| Unexpected expression access | Plain bounded data, strict field and function allowlists, typed scalar evaluation and no executable user source. |
| Join, pivot, category or text amplification | Check output shape and lineage budget before staging. Bound unique keys, held text and response size. Existing quotas also run at commit. |
| Race, cancelled work or deletion | Cooperative cancellation and synchronous commit boundary. Immutable parent pins and multi-parent deletion checks. |
| Rendering or privacy disclosure | Text-node rendering and bounded previews. Calculated values, keys, parameters and lineage stay inside authorized volatile workspace storage. |

Defensive tests include unexpected syntax, stale tokens, cancellation, quotas, both-parent protection and actual real-worker revocation with a simulated role provider. The existing production `IMPORTS_DISABLED` gate continues to apply. Production activation remains under its separate authorization.
