# ML06 Part 1: data and splits

How a worksheet becomes the typed columns and the split that the ML worker takes. ML Studio is switched off, and nothing in PyPlot starts this code.

| File | What it does |
|---|---|
| `pyplot/core/ml/data/cells.mjs` | Reads one cell, judged by PyPlot's own validation |
| `pyplot/core/ml/data/repeats.mjs` | Finds repeated rows by the key columns that a person chose |
| `pyplot/core/ml/data/worksheet-rows.mjs` | Chooses the usable rows, counts every other row with a reason, and builds the columns |
| `pyplot/core/ml/splits/split-planner.mjs` | Makes the final test and the folds. The contract then proves the plan |
| `pyplot/core/ml/integration/data-service.mjs` | The worker operation `mlData`: check, prepare, profile and release |
| `pyplot/core/ml/integration/worksheet-entry.mjs` | A separate worksheet worker that has the operation. The live one does not |

## Rules

- **Repeats** are only counted unless a person chooses otherwise. Removing them needs a confirmation that names the exact rows, and happens before the split. Only a predictor, an identifier, the group or the time can be a key. The target is refused as a key by the service and by the contract. The kept row is chosen by place or time. Several tests on one heat are not repeats unless the chosen keys say so.
- **Groups and linked repeats** stay on one side of every split. If the data cannot support the request, it is refused with a reason. A weaker split is never used instead.
- **Equal class shares** are found whenever they exist, also for rare classes. Keeping repeats together works with them only when nothing repeats.
- **Blanks** are what the worksheet's validation settings say they are. With the usual settings, empty text is missing and a cell with only spaces is not: it is invalid in a number column and real text in a text column. A category needs a visible name, so real text without one is refused at the first check.
- **Detection limits** stay limits. A category cannot hold one, so the first check refuses it, or the row is left out. Names such as "<40" must be listed as levels of the column.
- **Too much data** is refused with the counts. Rows are never sampled.
- **Held-back rows** are not described before the final test. The report counts blanks in training rows only, and the Data Profiler gets the training rows only. A profile lives as long as its split: a new split of the same worksheet, a release, a deleted worksheet or too many open splits end it, also while a page is being read. So a worksheet has one open split at a time.

## What the held-back rule does not cover

- `check` runs before a split exists, so its counts cover every row. They are counts of usable rows, reasons and repeats, never values.
- A blank, group, time or repeat key decides which rows are used or how they are divided. Changing one of those can change the split itself.
- Rows with a blank, invalid or limited target are left out before repeats are looked for, because they cannot train or test anything. So a blank target can change which row of a set is kept. The value of a target cannot.
- A person who looked at one split and then makes another has already seen rows that are now held back. A copy of a worksheet is another worksheet, with its own split.
- `prepare` hands the page the held-back values too, because the ML worker needs them for the final test. Part 3 must not show them.
- The worksheet itself stays open to its owner. This keeps ML Studio from showing the rows; it does not hide a person's own data from them.

## Files here

- `worksheet.mjs` builds the test worksheet: the 480 stored ML04 rows, mixed with 20 rows that must be left out.
- `planned-split.json` holds the split that the planner makes and the answers for it. `make_plan.mjs` writes the split, and `make_reference.py` adds the answers with ordinary Python and scikit-learn.
- `version-1.json` holds hashes made before version 2 of the data contract existed. They prove that version 1 has not changed.
- `harness.mjs` is the page for `scripts/pyplot-ml-foundation-browser.mjs`.
