# DOE12 qualification and release acceptance

This record covers the DOE implementation in [PR #612](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/612). It separates verified workflows from open coverage and activation gates.

## Qualification coverage

| Workflow | Reference and acceptance check |
| --- | --- |
| Factorial, general factorial, and screening | [Twenty-run packaging reference](DOE00_FACTORIAL_QUALIFICATION.md) compares coded effects, curvature, pure error, lack of fit, and model summary with the recorded Minitab 22.21 results. The general and [screening](DOE04_SCREENING.md) tests check unbalanced cell means, signed aliases, orthogonality, and foldover. |
| Binary response and dispersion | [DOE05](DOE05_RESPONSES.md) checks events and trials against row-wise binary fits, separation and invalid counts, and the equivalence of repeated readings, replicate rows, and SD with count. |
| Restricted randomization | [DOE06](DOE06_SPLIT_PLOTS.md) covers balanced and incomplete split plots, assignment validation, and the distinction between whole-plot and subplot error. |
| Response surface and mixtures | [DOE07](DOE07_RESPONSE_SURFACES.md) and [DOE08](DOE08_MIXTURES.md) cover Seal Strength and Fondue Recipe, bounded predictions, design geometry, and binary surface fits. |
| Taguchi and optimal design | [DOE09](DOE09_TAGUCHI.md) and [DOE10](DOE10_OPTIMAL_DESIGN.md) cover static and dynamic responses, array assignment, confirmation, exhaustive small-candidate comparisons, and preservation of protected runs. |
| Response optimization | [DOE11](DOE11_RESPONSE_OPTIMIZER.md) covers interior and boundary optima, conflicting and infeasible goals, fit provenance, confirmation, and report downloads. DOE12 adds an exact-step test that distinguishes settings close together at a large physical offset and rejects off-grid manual values. |
| Workspace and browser | Existing DOE fixtures exercise creation, analysis, edit, drill-down, download, and native browser-local save/reopen per family. DOE12 adds a mixed legacy/new snapshot test, verifies that rejected input leaves the loaded registry and fit intact, and checks the default portable-import lock. |

The new numerical checks use independent orthogonal contrasts and the Hadamard determinant bound. The 4,096-run factorial has 37 model columns, error SS 1,024 and 4,059 error DF. At the 400-candidate limit, the 4-run linear model reaches determinant 64 at the four corners. The factorial probe also cancels after computation begins and verifies that the registry is unchanged. Three Windows x64 runs (Node 24.24.0, Intel Core 7 240H) measured the computation at 180–338 ms for factorial and 67–820 ms for optimal selection. These measurements cover the worker service on the stated host and inputs, including an overlapping browser run.

The optimizer browser fixture drives the setup, sensitivity slider, confirmation, export, and native local restore. It exercises keyboard and touch controls and scans setup and docked editing with axe-core 4.14.1 when configured. Automated scans do not substitute for a human screen-reader review.

## Worked examples

### 20-run packaging experiment

Open **Stat → DOE → Create Factorial Design**. Use Temperature 150/170, Dwell time 2/4, and Pressure 30/50. Choose one block, two replicates, four centers, and clear randomization for this worksheet. Enter these readings in standard run order in the **Seal strength** column.

```text
48.75, 49.25, 41.75, 50.25, 51.25, 54.75, 42.25, 53.75,
50.75, 51.25, 43.75, 52.25, 53.25, 56.75, 44.25, 55.75,
54, 55, 55, 56
```

Open **Analyze Factorial Design** and use terms through second order with curvature enabled. Check coded effects A = 6, B = −4, C = 3, AB = 4, AC = 1.5, and BC = −1. Curvature SS is 80 and residual SS is 18. Inspect a residual’s worksheet row and save the workspace. Reopen it and check the ANOVA, selected model settings, and worksheet linkage.

### Balance seal strength and cost

Import the following original example as an ordinary worksheet, or paste it into a worksheet. Fit **Yield** and **Cost** separately with **Analyze Factorial Design**, selecting Pressure and Speed at −1 and 1 and **Main effects** for each fit.

```csv
Pressure,Speed,Yield,Cost
-1,-1,6.8,20.8
-1,-1,7.2,21.2
-1,1,8.8,16.8
-1,1,9.2,17.2
1,-1,10.8,22.8
1,-1,11.2,23.2
1,1,12.8,18.8
1,1,13.2,19.2
```

Open **Response Optimizer** and choose both fits from that worksheet revision. Set Yield to **Maximize**, lower bound 6 and target 14. Set Cost to **Minimize**, target 17 and upper bound 24. Leave weights and importance at 1. The optimum is Pressure 1 and Speed 1, with predicted Yield 13 and Cost 19 and composite desirability 0.79057. Move the sensitivity slider to explore the tradeoff. Create two confirmation runs, enter Yield 12.8 and 13.1 and Cost 19.2 and 18.9, then compare. The observed means are 12.95 and 19.05. Export summary CSV and full report HTML. Save and reopen to verify the pinned predictions and observations.

## Open release gates

- The branch implements the DOE00–DOE11 slices. The broader plan still lists DOE-specific Box–Cox, automatic model selection and Lenth screening, a dedicated Experiments navigator, imported response joins by Run ID, and planned-versus-actual run lifecycle controls. The existing diagnostics are DOE plots. Full Residual360 integration, an every-family Minitab parity claim, and unrestricted cross-family model support remain outside the qualified scope.
- Authenticated staging on the exact candidate, human screen-reader and visual signoff, and activation are separate. No staging or production deployment is part of this PR task. The checked-in worker settings keep cloud persistence and portable workspace imports disabled.
- The engineering gate is [exact-head PR checks](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/612/checks). Compare against current main and keep the browser evidence with the candidate.

## Rollback path for a separately authorized release

1. Record the exact pre-release production deployment and its commit before any future promotion. Keep that deployment available for an atomic rollback. No database migration is required by DOE12.
2. Preserve the browser-local workspaces. Before moving a user back to the old application, export ordinary worksheet CSVs for immediate data access and retain a complete workspace backup on the DOE-enabled build. Avoid replacing or clearing local storage. The pre-DOE reader does not support DOE result workspace schemas, so a pre-DOE build cannot be relied on to open those projects directly.
3. If an authorized production rollback is required, promote the recorded pre-release deployment. Verify admin-only PyPlot, existing workspace open/save, and the disabled cloud and portable-import gates. Keep the DOE build revision available privately to recover DOE projects when authorized. Make any later permanent rollback through a reviewed source change.
4. The local rollback exercise tests backward reading on the new build and rejects a truncated archive without replacing the original registry. It leaves production rollback and hosted recovery rehearsal for authorized staging.

## Repeatable checks

```powershell
node --test (Get-ChildItem tests/pyplot-doe*.test.js).FullName
$env:PYPLOT_DOE_OPTIMIZER_ONLY='1'
# Optionally set PYPLOT_AXE_SCRIPT to the installed axe-core 4.14.1 axe.min.js.
node scripts/pyplot-shell-browser.mjs
```
