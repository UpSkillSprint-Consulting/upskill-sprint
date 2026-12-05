# Phase 1.3.0 internal verification and independent handoff — PR #440

Reviewed head c32ff3ac95b4850fc6781b2cd84751d606b1faba; current main 5cf2d03b7a83d31fc5f1a728140fe81ba322dec1, zero behind. PR #439 merged. Prior 6f41b1e: 165 native, 11 navigation, Chromium/WebKit green. c32ff3a core green; full comparison 47566292017 failed before executing tests because event retained old stacked base 3942472. PR now targets main; fresh commit triggers correct baseline. No acceptance waiver.

## Internal source review findings and remediation
| ID | Finding | Disposition |
|---|---|---|
| F130-01 | Empty, sparse, object or oversized preview headers accepted by pure normalization; could preserve mutable objects or malformed metadata | Reject before mapping; regression added |
| F130-02 | Mapping JSON equality conflates signed zero; temporal mismatch with absent optional fields silently accepted; forged mapping plan accepted | Object.is levels, canonical encoding and UTC default, exact temporal metadata, private WeakSet of plans; tests added |
| F130-03 | Distinct location descriptors can identify same worksheet name with different IDs, or one ID with conflicting names | Validate cross-selection sheet and scope-sheet identity; regression added |
| F130-04 | Prior regression run used stale PR event base | Fresh exact-head workflow after retarget; no gate waiver |

## Focused independent reviewer instructions
Review the actual current head, not just c32ff3a. Check all changed files and run regression tests. Reproduce C13-05/06/07, P12-20 and F130-01/02/03; fix any in-scope gaps, add tests, commit to this branch and repeat exact-head validation. Inspect contract behavior for duplicate identifiers, sparse/malformed data, temporal metadata, role references, deadline boundaries, cancellation and meaningful progress. Validate the proposed ingestion design and threat register, particularly child trust boundary, batch ACK and resource accounting, stable identity, authorization at commit, no main-thread row copies, atomic metadata and full-scope validation. Proposed resource ceilings are not approved or implemented; recommend or justify changes, do not claim production safety. No actual parser, live file access, network transfer or public registration path in Phase 1.3.0. No policy changes, merge or activation.

Acceptance requires full comparison against current main on exact head, added/changed/missing/skipped zero and accepted true; core/browser/required checks green; independent design/security approval and owner merge authorization. Record exact SHAs, findings, tests, residual gates and separate verdicts for foundation merge, Phase 1.3.1 transport implementation, and real imports. Real imports NO-GO. P12-02 actual transport and P12-20 atomic sidecar persistence remain future work. No independent score or approval claimed by implementation assistant.
