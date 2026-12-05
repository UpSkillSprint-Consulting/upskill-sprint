# Dataset configuration v1

Draft metadata is independent of raw observations. Stable draft column IDs are distinct from registry-assigned column IDs; mapping at commit is future work. Explicit specifications are user-provided engineering requirements, never control limits or inferred from data. Precision is display metadata. Original ordering remains default; explicit sort metadata does not sort rows. Missing tokens are declarations, not applied transformations. Temporal/parser options require adapter support and full validation. Subgroup and stage are distinct references. Versioned config is accepted by the controller; the synthetic UI still exposes basic name/header/type settings. Advanced fields and multi-location UI are outstanding. Controller dirty state requires explicit apply or discard before leaving an editable stage. Authorization loss clears drafts under existing policy.

## Phase 1.3.0

Ordering columns require numeric or temporal types; subgroup and stage references require corresponding declared roles and distinct IDs. Pure configuration mapping plan preserves full sidecar and maps only registry-supported fields; ID binding checks ordered registry metadata. Atomic sidecar storage remains open, no registration path wired.

## Phase 1.3.0 independent verification (V130-01/03)

Designation roles and references must agree both ways: the `subgroup`, `stage` and `order` roles may each mark at most one column, and only the column referenced by `subgroupId`, `stageId` or `order.columnId`. Referenced subgroup and stage columns still require their role; an ordering column may be referenced without the optional `order` marker. Category levels must fit the column type (finite numbers, safe integers, strings or booleans); temporal columns cannot declare levels; `mixed` and `unknown` accept any scalar.
