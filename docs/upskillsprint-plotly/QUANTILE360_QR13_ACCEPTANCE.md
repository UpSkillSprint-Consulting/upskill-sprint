# Quantile360 QR13 release acceptance

Release qualification starts from `0370ce36915c3d185f97896d6034539089e49f84` in [PR #549](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/549). All five QR12 workflows passed. The [browser workflow](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51208858652) exercised the saved model and Python exports, browser scoring and account cleanup. The [full regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51208858429) compared the candidate with current main at `78d10ae1116f4f076d07bfc972aca87ba2968cda`.

| Gate | Opening evidence or remaining work |
| --- | --- |
| 11.01 Scope and requirements | QR01–QR10 cover request validation, fitting, the two entry points, inference, validation, scenarios and dashboard presentation. The [QR11 qualification matrix](QUANTILE360_QR11_QUALIFICATION.md) lists numerical and engineering evidence by package. [QR12](QUANTILE360_QR12_REPRODUCIBILITY.md) covers portable model scoring and script replay. |
| 11.02 Integrated regression | The new acceptance test reopens a workspace with a newer worksheet revision, reconstructs the pinned fit and compares exported JSON, Python script and scoring output. Obtain final integrated browser, screen-reader and reference-device evidence on the release candidate. |
| 11.03 Security, privacy and recovery | QR12 verifies authorization and clears scoring files on account changes. Review the final candidate’s account boundaries, data retention and export flows. Cloud workspaces are disabled in source. Portable workspace imports are enabled in the inherited worker configuration on main. Confirm the intended release setting separately from the saved-model scorer. |
| 11.04 Isolated preview and staging | Requires explicit approval for the intended environment and exact candidate. |
| 11.05 Rollback | Rehearse restoring and opening a pre-release workspace with the prior reader. QR12 model JSON v1 is separate from workspace results schema 49. |
| 11.06 Specialist and owner acceptance | Human statistical and engineering sign-off, package-specific R quantreg comparison, reference-device memory calibration and owner visual acceptance remain open. |
| 11.07 Release decision | Record the owner’s release decision after the preceding gates are resolved. |

Run `node --test tests/pyplot-quantile-release-acceptance.test.js`. The acceptance fixture uses local data and archive codecs and adds no new access policy, import feature, or workspace schema.
