Phase 1.2 — Universal Data Import Wizard (administrator-only demonstration)

**Decision: HOLD — not yet authorized to merge. Engineering gates passed at 3bc5e81; process gates remain.**
B11.6 focused independent verification (2026-12-05) scored 72.6/100 with the 090631d method (68.5 at 090631d and 70.1 at 4788d94 are historical, not inherited).

### Exact-head evidence (3bc5e81 vs main 2f27b1b, zero behind)
- G-02 full regression run 47535760395: 3783 → 3873 tests, 173/173 existing failures kept visible; added/resolved/changed/missing/skipped all 0; `accepted: true`.
- PyPlot core #71, browser smoke #44 (7 Chromium + 7 WebKit groups, browser benchmark), Individual tool access (permissions, Chromium, WebKit), Exam access, Excel Formula Sprint, Material checker, Smart lesson search, Stateless test bank and Netlify preview all green.
- Independently re-verified: C13-01 comparator fix and A10-03 recovery, each with a mutation check (the new tests fail without the fix); 14 archived audit originals byte-identical to their source ZIPs.

### B11.6 corrections (on this branch only after they are pushed; each push resets exact-head acceptance)
- 513f66f — B11.6-01: comparator now rejects tests *introduced* as skip/todo (previously accepted silently; latent, since the candidate has none).
- 1a7b5f2 — C13-10: benchmark evidence records the measured commit, PR head/base and dirty flag instead of `GITHUB_SHA` alone.
- Records: acceptance record, tracker, core status and `audits/phase-1.2-b11.6/`.

### Scope
Versioned source/location descriptors and per-location drafts; synthetic Excel/CSV/TSV/JSON/clipboard/manual/sample workflows; preview, configuration and structured diagnostics; explicit apply/discard and warning gates; admin session lifecycle, cooperative worker watchdog and cancellation, command allowlists and isolated preparation fixture. **Actual file parsing, ingestion transport, production registration, persistence and public release are excluded. Import remains disabled.**

### Release gates
| Gate | Verdict |
|---|---|
| Phase 1.2 shell merge | CONDITIONAL GO for an exact head with all required checks green (3bc5e81 qualifies today): needs one approving review, owner visual acceptance and explicit merge authorization; mark Ready for review |
| Phase 1.3 parser development | CONDITIONAL GO after merge: C13-05/06/07, P12-02 transport design, P12-20 mapping and parser threat model in phase |
| Real imports | NO-GO: G-01 live role matrix (Option B defers it only until activation), C13-03/04, P12-02/03/04/07/10/11/13/14/15/19, manual assistive-technology review |

### Records
- `docs/upskillsprint-plotly/FINAL_ACCEPTANCE_RECORD.md`
- `docs/upskillsprint-plotly/PHASE_1_2_REMEDIATION_TRACKER.md`
- `docs/upskillsprint-plotly/audits/phase-1.2-b11.6/` (report, defect register, scorecard, commit register, comparison evidence, remaining requirements)
- `docs/upskillsprint-plotly/audits/phase-1.2-closeout/` (090631d re-audit, archive manifest)

No production deployment, policy change or account change authorized.
