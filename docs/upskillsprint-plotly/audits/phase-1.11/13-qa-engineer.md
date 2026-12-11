# QA engineering review

## Independent candidate recheck

Independent AI audit context `final_audits` reviewed candidate `0e37d8ac044bd788853589cd952a092c35351af4` without authoring the implementation. Specific worker and menu findings accepted. Full interruption, browser restart and expiry matrix still tracked by numbered requirements. [Provenance, inspected sources, test evidence and disposition](FINAL-SPECIALIST-REVIEW.md#13-qa-engineer)

## Historical closure evidence for the application revision

Application revision `37fe226c333c476723bbf1da9e947ced704903f9`. The original reviewer and earlier findings are preserved below. [PR evidence and reviewer scope](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685).

Separate QA review inspected the real-worker browser smoke path and Window sign-out event fixture. Hosted Auth and REST security assertions now have real isolated evidence. The simulated cancellation event and the real signed-in application account-menu journeys are tracked as distinct evidence.

Reviewer was an implementation author. Independent QA acceptance remains pending.

The integrated browser fixture exercises save, autosave, New, reload, restored history and analyst settings, portable download, concurrent-tab conflict, separate copy, deletion, account switch, and revocation. The adapter fixture covers transaction errors and resource limits below the UI.

The initial open action was attempted inside a closed disclosure. The fixture now opens the row disclosure with the keyboard before choosing Open. The browser fixture also checks that the intended role exists before assigning a variable after the selected analysis changes.

## Independent QA review

I exercised the UI state transition with the real WorkspaceSession and a minimal DOM test double. Dirty state survived a same-user transient authorization failure, the browser unload listener requested confirmation while the workspace was suspended, and New opened a confirmation after recovery. A separate direct worker check confirmed the recovery generation for a committed replacement.

The existing account menu sign-out directly invokes the authentication API. The persistence view's browser-unload warning does not guard an in-page sign-out. Requirement 85 needs an explicit dirty-state guard on user-initiated sign-out, with server revocation and account changes continuing to take effect unconditionally. The shipping integration and its browser replay remain to be verified.
