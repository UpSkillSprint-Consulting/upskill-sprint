# ML03: pipeline builder prototype

An interface prototype for ML Studio. It edits and checks a pipeline on made-up column details. It trains nothing, shows no made-up results, and is not part of the published site.

To see it:

```
node scripts/pyplot-ml-experiments/ux/preview.mjs
```

Then open the address it prints. The preview runs on your computer only and serves six listed files.

The page is stored as `prototype.html.tmpl`, not as an `.html` file. A sitewide test requires every `.html` file to carry the live site's shared scripts, and a prototype should not load those. No shared test was changed and no exception was added.

## What it settles

| Question | Answer in the prototype |
|---|---|
| Free-form graph or fixed stages? | Fixed stages: numeric and category lanes side by side, then steps on all columns, then one model. A loop, a loose step or a second model cannot be made. |
| Is everything possible without dragging? | Yes. Each step has move, duplicate and remove buttons. On a keyboard, Alt+Up and Alt+Down move a step and Delete removes it. Dragging is an extra. |
| What happens on a phone? | One column. Settings open directly under the selected step. It fits a 320 px screen. |
| Where do problems show? | On the step itself, as a count on the section, and in one list before running. Each one links to where it is fixed. |
| Can a step go in the wrong lane? | No. The lane only offers its own steps, a drop from another lane is refused, and an opened recipe is refused with a reason. |
| What does a recipe hold? | Roles, split, search and steps. Selection and screen layout are left out, so they can never change a result. |
| How are rows split? | Five ways: groups together, groups together in time order, time order, equal class shares, or shuffled. Each says which column it needs. |
| Who decides the kind of prediction? | The person does, from the choices the target allows. A date can never be the target. |
| What happens after the final test? | It is spent. Editing makes the result out of date, and a later experiment is told that the held-back rows were already seen. Undo does not clear this. |
| Where do charts go? | In Results, not in setup. Results has six sections and seven run states. |

## Files

- `model.mjs`: pipeline rules, with no page code
- `catalog.mjs`: steps, settings and the sample columns
- `app.mjs`, `ux.css`, `prototype.html.tmpl`: the interface, using PyPlot's own colours and sizes
- `preview.mjs`: the local preview, with a strict content policy
- `check-browser.mjs`: keyboard, drag, theme, width and accessibility checks

## Checks

- `node --test tests/pyplot-ml-ux-prototype.test.js`: rules, recipe refusals, 3,000 random edit sequences, the preview, and proof that the published site leaves the prototype out
- `AXE_PATH=/path/to/axe.min.js node scripts/pyplot-ml-experiments/ux/check-browser.mjs`: keyboard, drag, focus, settings, recipes, final test, five sections, two themes and three widths, in Chromium

## Not covered

- No test with a screen reader, a real phone or a real user. The automatic scan does not replace these.
- WebKit had a basic check only (loading, keyboard move, undo and every section) in WebKitGTK 2.52.6. Safari itself was not tested.
- The catalog, wording and limits are proposals. ML01 decides the real contracts, and nothing here should be imported by production code.
- Column counts are estimates. Real counts depend on the training rows of each fold.
- On touch screens, steps move with buttons, not by dragging.

## Left for later packages

The prototype checks a plan. It never splits rows, trains, scores or applies weights.

| Needed in the real tool | Package |
|---|---|
| Final contract for task, roles, weight, measure, gap, split and evaluation ledger | ML01 |
| Saved ledger that uses real experiment and split identities. The prototype compares recipe text and forgets when the page closes | ML01, ML06 |
| Stable row identity, and split membership that can be checked later | ML01, ML06 |
| Stop, restart and refusal of late messages | ML04 |
| Controls for target, roles, groups, time, gap and weight, with real row counts | ML07 |
| Real splits, including time blocks that never cut a heat in two, and a gap measured in days | ML08 |
| Every preparation step learned inside each fold | ML08, then ML11.05 to ML11.07 |
| Equal class shares, including within groups | ML13 |
| Row weights: refuse missing or negative ones, pass them to each model that supports them, and to the measure | ML08, then each model's package |
| Which measures each model supports, from its capability record | ML01, ML08, ML13, ML14 |
| Real column counts per fold in place of estimates | ML06, ML08 |
| Time estimates and warnings before long searches | ML04, ML15 |
| Python export and safe model files | ML18 |

No gap after a check is offered, because time order splits here never train on rows later than the check.

## Decisions for the owner

1. Fixed stages instead of a free-form graph.
2. Section names: Data, Validation, Build, Run, Results.
3. Menu location. The plan proposes Stat → Machine Learning → ML Studio.
