# ML06: data, splits, saved results, charts and Python files

Part 1 comes first. [Part 2](#part-2-saved-results), [Part 3](#part-3-charts-and-results) and [Part 4](#part-4-python-files) are below.

How a worksheet becomes the typed columns and the split that the ML worker takes. ML Studio is switched off, and nothing in PyPlot starts this code.

| File | What it does |
|---|---|
| `pyplot/core/ml/data/cells.mjs` | Reads one cell, judged by PyPlot's own validation |
| `pyplot/core/ml/data/repeats.mjs` | Finds repeated rows by the key columns that a person chose |
| `pyplot/core/ml/data/worksheet-rows.mjs` | Chooses the usable rows, counts every other row with a reason, and builds the columns |
| `pyplot/core/ml/splits/split-planner.mjs` | Makes the final test and the folds. The contract then proves the plan |
| `pyplot/core/ml/integration/data-service.mjs` | The worker operation `mlData`: check, prepare, identify, profile and release |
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
- `prepare` hands the page the held-back values too, because the ML worker needs them for the final test. Part 3 does not show them.
- The worksheet itself stays open to its owner. This keeps ML Studio from showing the rows; it does not hide a person's own data from them.

## Files here

- `worksheet.mjs` builds the test worksheet: the 480 stored ML04 rows, mixed with 20 rows that must be left out.
- `planned-split.json` holds the split that the planner makes and the answers for it. `make_plan.mjs` writes the split, and `make_reference.py` adds the answers with ordinary Python and scikit-learn.
- `version-1.json` holds hashes made before version 2 of the data contract existed. They prove that version 1 has not changed.
- `results.mjs` makes finished runs without a model, a session that scores without one, and project storage in memory, for the Node tests.
- `make_old_projects.mjs` made `old-projects.json`, with the code from before ML results existed.
- `probe-feature.mjs` describes the ML04 test model as a feature, with test charts and a preset. `page-entry.mjs` adds it to the real page in one browser check.
- `python-probe.mjs` adds the Python version of the test model, and makes a saved run from `planned-split.json`.
- `harness.mjs` is the page for `scripts/pyplot-ml-foundation-browser.mjs`.

## Part 2: saved results

| File | What it does |
|---|---|
| `pyplot/core/ml/persistence/row-bits.mjs` | Stores a set of rows as one bit for each row |
| `pyplot/core/ml/persistence/saved-experiment.mjs` | One experiment: recipe, rows, split and result, tied together by their hashes |
| `pyplot/core/ml/persistence/result-addition.mjs` | What project files need to know about ML results, and how the record of final tests continues |
| `pyplot/core/ml/persistence/experiment-store.mjs` | The experiments on the page, and the only safe order for a final test |
| `pyplot/core/ml/integration/add-saved-results.mjs` | Adds all this to the separate worksheet worker. The live one does not have it |

### Rules

- **A project without ML results does not change.** It keeps its version and its exact bytes. `old-projects.json` holds files made before this code existed.
- **Projects with ML results use version 80.** The live PyPlot refuses them with a clear message and changes nothing.
- **One experiment is one of the 12 results**, however many combinations it tried. All ML results in a project together may use 12 MB.
- **Opening a project never trains or scores.** A trained model is never saved.
- **A final test is written down and saved before anything is scored.** If that save fails, nothing is scored. If the page closes after it, the rows count as used.
- **A saved experiment stays tied to its run.** When it is made, its rows, filter, left-out rows, repeat rules and split are compared with the whole projection, and one hash keeps them together from then on. The worksheet confirms the labels of the used rows and the filter at every save and every opening. No value is read for that.
- **A final test score must follow its own opening** in the record: the same model, recipe, split, worksheet version, reuse state and time.
- **A saved experiment is checked as strictly as new data:** its recipe, rows, split, repeat rules and counts must fit together, and the held-back rows must be the ones in the record.
- **The record of final tests outlives its results.** It stays when a result or its worksheet is deleted. A save cannot shorten it. Opening an older revision goes on with the newest record. An older ML copy that is opened in the same visit goes on with what the visit knows; an ordinary project stays as it is.
- **An incomplete record is never treated as a clean one.** If the newest revision is damaged, the revisions before it are searched. The project opens for viewing, is marked `ledgerIncomplete` for good, reports "unknown" in place of "unused", and runs no final test. An older ML copy of such a project, opened in the same visit by name, from a file or from the cloud, is marked too, even if no entry of the record is left. The same happens if this visit knows another history of the worksheet that cannot be joined.

- **An ordinary project that becomes an ML project gets the record that the visit knows** (`ML06-ORDINARY-HISTORY`). Until ML results are added, it stays exactly as it was. Then the page asks the worksheet worker (`finalTestRecord`), and the status is "unknown" until it answers. The worker does not rely on the page: it refuses a save that leaves out what it knows, or that opens a new final test while a part of the record is lost. That save comes before the scoring, so nothing is scored.

### What the record cannot do

- **An old exported file.** Opened in a new visit, it starts with the record it was saved with. In the same visit, the longer record is used. An older copy that was saved as its own project before the test, and is opened only in a later visit, is the same case.
- **An older cloud revision.** See the open blocker below.
- **A damaged newest revision marks the project even if it never had a final test,** because nobody can tell any more. A final test then needs the data in a new project.
- **A file that was rebuilt on purpose, with every hash renewed.** The worksheet still refuses other rows and another filter. Changed repeat rules or left-out counts cannot be noticed then without reading the values again.
- **A compatible copy for older versions of PyPlot** leaves out all results, and so the record too.
- It protects final test scores by their hash. Fold scores of a result without a final test are protected only by the checksum of the project file.
- It cannot stop someone who builds a new project from the same data.

### Open blocker: ML06-CLOUD-HISTORY

An older cloud revision that is opened in a new visit does not know about later final tests, because the worker gets that one file and nothing about newer revisions. **ML Studio may not be used with cloud projects until this is solved.** A test named after this blocker records the gap and fails as soon as it is closed. Until then the cloud publish function refuses every project with ML results.

### Still to do

The live page does not show ML results and does not carry them when it saves. Part 3 has the view for it, but nothing on the live page adds it, and the live worker refuses such a project. Once ML Studio has been switched on, this reading code must stay in the live worker even if training is switched off again, or saved ML projects can no longer be opened. The cloud publish function needs it too.

## Part 3: charts and results

| File | What it does |
|---|---|
| `pyplot/core/ml/integration/features.mjs` | The one list of methods, measures, splits, searches, charts and presets, with the proof for each way of running them |
| `pyplot/core/ml/integration/feature-list.mjs` | The features of this release. It is empty until a slice is qualified |
| `pyplot/core/ml/integration/charts.mjs` | How a slice describes a chart, what a chart may see, and which charts fit a result |
| `pyplot/core/ml/persistence/chart-view.mjs` | The chosen charts, their order and their look, as they are saved |
| `pyplot/core/ml/integration/result-view.mjs` | An ML result in PyPlot's own results area |
| `chart-picker.mjs`, `chart-look.mjs`, `chart-plot.mjs`, `dom.mjs` in the same folder | The Charts control, the graph options, and the drawing with its table |
| `pyplot/core/ml/integration/add-result-view.mjs` | Adds the view to the page. Nothing loads it yet |
| `scripts/pyplot-fixtures/ml-manifest.mjs` | Finds the browser checks of the slices in `scripts/pyplot-fixtures/ml/` |

### Rules

- **One list.** The ML worker gets its capability record from the feature list. A test compares it with the record that ML04 proved.
- **Three modes.** An item is Browser + Local, Local only or Not qualified. Without proof for both the .py and the .ipynb file it is Not qualified, also when it runs in the browser. The weakest part decides for a whole recipe, and each blocking part is named. The test model of Part 3 stays Not qualified. `python-probe.mjs` holds the same model with the proof of Part 4.
- **A preset is ordinary steps.** Its recipe has the same identity as the same steps chosen by hand. A preset gives a new configuration to look at; it does not change a draft or start a run.
- **A chart is numbers.** A slice cannot send markup, code or settings for the drawing library. A value that could not be worked out is a gap, named in the table, and never zero.
- **Held-back rows are not shown before the final test.** What a chart gets does not contain them, nor which rows they are.
- **The evaluation always stays:** the state, the scores, the rows, the split, both identities and every warning, whatever charts are hidden.
- **Looks are only looks.** The choice, order and theme are saved beside the experiment. They change no recipe, score, hash or record of final tests, and start nothing.
- **A chart is drawn here only with proof for the browser.** One that is proved only as Python files is "Local only": it stays in the plan and in the saved choice, says why, and is not drawn. The reason tells the drawing of saved numbers from a calculation of the chart's own. The function that makes a chart cannot be reached around this check, and the check is repeated for the exact result that is drawn, with its task and model (`ML06-P3-04`).
- **A chart cannot change what it gets.** Each result gives one copy that is frozen all the way down, shared by its charts.
- **A chart that needs its own calculation is never made by choosing it.** It is listed with its cost. The slice that owns it adds the button.
- **Themes are PyPlot's own:** the whole theme list and the person's saved themes, for all charts or one. A saved theme is stored whole, so it survives its deletion. Guide lines keep the text colour and a dashed line.

### Limits

- The charts here belong to the test model. The product has none until ML09 adds them, so an ML result would show its evaluation and say that there are no charts.
- Charts can hold points, lines and bars. Heatmaps, such as a confusion matrix, need a second version of the chart record; the slice that needs one asks for it.
- Pictures and tables cannot be downloaded from an ML result yet. Part 4 makes the Python files, and ML09 adds the buttons.
- An ML result cannot be duplicated, and there is no "Edit analysis": the builder is ML05.

## Part 4: Python files

| File | What it does |
|---|---|
| `pyplot/core/ml/integration/python-export.mjs` | Checks what can be written, describes it as plain data, and writes the files |
| `pyplot/core/ml/integration/python-source.mjs` | The Python that every export shares. Fixed text |
| `pyplot/core/ml/integration/python-code.mjs` | Writes values and library calls as Python |
| `pyplot/core/ml/data/source-identity.mjs` | One hash over everything in the worksheet that decides an analysis. The worksheet worker makes it (`mlData`, identify) |
| `pyplot/core/ml/integration/zip-files.mjs` | One ZIP of the same files |
| `scripts/pyplot-ml-foundation-python.mjs` | Runs the exported files for real, offline, and compares every number |

An export has `analysis.py`, `analysis.ipynb`, `requirements.txt`, `requirements-notebook.txt` and `README.md`. The script and the notebook are made from the same sections.

### Three kinds

| | When | What it does |
|---|---|---|
| Exact replay | A finished or stopped run, its worksheet, and the person agrees that the files say which rows were used | Checks that the file is the same data, chooses the rows again, repeats the recorded combinations, and compares each score |
| Template | Any run | Trains again on the data that it is given, with a new split. It carries no old score |
| Planned | A draft that was never trained | The same as a template. No run, model or worker is needed |

### Rules

- **Making the files trains and scores nothing.** It only writes text, and works without the ML worker.
- **The whole recipe or nothing.** A step, measure, search or column without proof or without Python stops the export, by name. A chart that cannot go in is named in the README with its reason.
- **The final test stays closed.** `RUN_FINAL_TEST` is False in every file. A replay can only repeat a final test that PyPlot has already done. PyPlot's record does not change.
- **No data in the files:** no cell, row label or prediction. They hold column names and the worksheet settings of those columns. Only an agreed replay holds which rows were used, hidden and held back, by their place, and the recorded scores.
- **The same data means every row and every column that mattered** (`ML06-P4-01`): target, predictors, group, time, repeat keys and the filter's columns, also in hidden and left-out rows, and the order of the rows. The worksheet worker says what they were; without that, or with a filter column that the file cannot read, there is no exact replay but still a template. Python then chooses the rows again and must get the recorded rows, counts and repeats. One more hash ties the row lists and the split together.
- **The columns of a filter must hold the same cells, written in the same way** (`ML06-P4-07`). A filter compares what is stored and not what it means: for it, "NA" is not "N/A", also if both mean that a value is missing. So these columns go into the hash a second time, by what is stored and its kind. Equal cells and the same filter always show the same rows, so the file needs to name only the column, and not what the filter looks for. Blank and empty text are one choice, as in the filter. If a file cannot show what is stored, such as the text "5" beside the number 5, there is no exact replay but still a template.
- **Every step asks for the ones before it** (`ML06-P4-08`). A notebook keeps what earlier runs made. So a step starts only if all before it have finished in the same run, with the same settings and the same file, byte by byte. Otherwise it stops. A step that starts first throws away what it and all later steps made, and the saved results. A cell that Python cannot read, such as one with a missing quote, never starts, so Jupyter is asked to tell about it: it ends the run as well, whichever cell it is (`ML06-P4-09`). Running only later cells again still works while nothing has changed. The script has the same checks, because both files are made from the same sections.
- **Scores are compared before the final test** (`ML06-P4-02`): every fold score, every average, the number of combinations and the chosen one. If one differs, the held-back rows are not scored and nothing is saved. A run first removes the results of the run before it. The last line says whether the recorded final test was repeated, was not run, or never existed. The same holds if somebody runs the cells of the notebook one by one.
- **How close a repeated score has to be** (`657-03`): within one millionth of its size. RMSE and MAE are errors in the unit of the target. In a nearly perfect fit only rounding is left of them, so differences up to 1e-11 of the largest number that was scored pass as well, and never more than 0.000001. Rows that were not scored do not count, so tiny errors do not hide behind large training values. The file prints both numbers each time, so a 0 never passes for an error without a word. R² has no unit, and for it 0.000001 always passes. Any other measure is treated like RMSE: if that is wrong for it, the file stops, and never passes too much.
- **Each chart gets its own copy of the numbers** (`ML06-P4-03`), made after everything is fixed. What a chart does to it reaches neither the results nor another chart.
- **Each chart has its own function and files** (`ML06-P4-04`), also if two IDs differ only in a dash.
- **Date cells of Excel are read as at import** (`ML06-P4-05`), in the time zone of the column, and so is text without a time zone. What the import refuses stops the file, with the line: a time that the clocks skip or repeat, a time in a column of dates, a time of day, a duration, a plain number, or a date in a column of numbers or text.
- **No random search** (`ML06-P4-06`). The ML04 test model spaces its values evenly whatever the seed is, so nothing proves one. Python is listed for each way of searching, and one without it stops the export. ML15 owns random search.
- **Names are data.** Every name is written as one Python string, and never into a comment, the guide or a file name. Steps can use only scikit-learn, NumPy and SciPy, and short functions that their own package brings.
- **A function of a package is one definition of fixed text.** It is written only if something uses it, after what it needs itself. ML08 needs such functions so that a file refuses what the engine in the browser refuses, and scores very small errors in the same way.
- **A model can say that it reads no predictor** (`657-01`), with `readsPredictors: false` beside its call. Nothing is then prepared for it, and it has no features. The baseline of ML08 is such a model.
- **Its name cannot clash** (`656-01`). In the file it starts with `helper_`, and nothing else does. A part of a library whose name the shared code or Python uses too is imported as `library_…`, for example the `mean` of numpy, because the shared code has a `mean` of its own. Names that start with `helper_` or `library_` belong to the exporter (`656-01A`): a function that gives such a name to an argument or a variable stops the export, because it would stand in front of the real one. So does a name that could mean two things, such as a function called `len` that calls `len`.
- **It sees only what it is given** (`656-02`). The exporter follows every name in it as Python does. It can use its arguments, its own variables, what it lists under `needs`, numpy as `np`, `DataProblem` to stop with a plain message, and the parts of Python that only calculate. Any other name stops the export, such as `guesses` or `HEADER`. So does a part that the exporter does not fully understand: an inner class, a decorator, two statements on one line, or `:=` in a lambda.
- **A score works on copies.** Whatever such a function does to its arguments, the saved predictions and the other scores stay as they are.
- This guards against mistakes, not against the author of a package.
- **A target transform is written around the model** by its own Python. Without that, the export stops, by name.
- **Cells, rows, repeats and splits follow PyPlot.** The same file, settings and seed give the same split. The check compares thousands of cells and every way of splitting for amounts.
- **Nothing is guessed.** Other data, a missing column, a missing package or other versions stop the file with a plain message.
- **Access is checked before and after the files are made,** for the same account.

### Limits

- Amounts only. Classes, row weights, a target transform without its own Python, and columns with a time of day or a duration are refused by name.
- The Python versions of the steps, measures and charts belong to the test model. ML08 and ML09 bring the real ones, and the download button. Nothing in the product can be exported until then.
- Half of a detection limit is used as its name says. No engine in PyPlot does this yet, so ML08 must compare it.
- PyPlot cannot save a whole worksheet as a file yet. A worksheet that was changed after its import needs that, or the changes made by hand in the original file. An exact replay refuses a file that is not the same.
- An exact replay is strict about the columns of a filter. An Excel file with the number 5 where PyPlot holds the text "5", or a cell "NA" that became empty at import, is refused, although the import would make the same of it.
- The steps notice changed settings, a changed file and cells out of order. They do not notice somebody who changes the numbers in memory by hand between two cells. In a replay, the comparison of the scores still does.
- Results of another export in the same folder, with other charts, are not removed. `results.json` names the charts that belong to it.
- Days before 1 March 1900 in a workbook that counts from 1900 are refused, because Excel counts them differently. Write them as text.
- A date and time without a time zone that was typed into a worksheet by hand is not valid in PyPlot, but it is read at import and here. An exact replay of such a worksheet refuses the file.
- The hash of the data cannot be turned back into values. But somebody who has all other values could try out a missing one, as with any such hash, so the agreement to share covers it.
- Tested with Python 3.14 on Linux. The packages are also published for Windows and macOS; that is not tested here.
