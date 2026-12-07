# Applied statistics

Reviewed the Phase 1.5 implementation worktree based on `f7ed5a1ee5e4d4348727ac230550cbaba98e8e13` in the independent data-contract review context. The reviewer inspected validation-values.mjs, data-access.mjs and the corresponding native or browser contract.

Reference: .NET 10.0.14, nine DateOnly/DateTimeOffset vectors and nine Double vectors. Nine temporal values and seven finite numbers matched exactly. The unsafe integer and underflow vectors intentionally reject values .NET rounds to 9007199254740992 and zero. Censor limits never enter numeric projections.

TV-A02, TV-A06. See the [findings register](../../PHASE_1_5_TRACEABILITY_AND_FINDINGS.md) for severity, reproduction, corrections and disposition. The PR acceptance comment records exact-candidate verification. This work is an AI review and requires separate human acceptance.
