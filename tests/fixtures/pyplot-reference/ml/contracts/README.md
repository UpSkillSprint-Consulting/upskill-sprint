# ML01: ML Studio contracts

The agreed formats for ML Studio, in `pyplot/core/ml/contracts/`. They check and describe data. They do not build splits, train, score, start a worker or draw anything, and nothing in PyPlot uses them yet.

| File | Contract | Main rules |
|---|---|---|
| `config.mjs` | `ml-config`, `ml-layout` | Data version, roles, split, steps, measure and search. One role per column, and the split must use every group and time role. Shuffled splits need the person to confirm that rows are independent. Screen layout is separate and cannot change a result |
| `projection.mjs` | `ml-projection` | Typed columns with row labels. Blanks, invalid values and detection limits stay marked. Rows may be left out only for reasons the configuration allows, and every one is counted |
| `split-plan.mjs` | `ml-split-plan` | Proves that a split has no overlap or shared group, is about the size asked for, keeps class shares and time order, and leaves out only rows it must |
| `capabilities.mjs` | `ml-capabilities` | What a runtime has browser proof for. The only catalog. Blanks and sparse tables are followed through every step. What is not known yet is listed as `deferred` |
| `run-context.mjs` | | What one run was asked to do. Every answer is compared with it |
| `messages.mjs` | Protocol 1 | Run, final test, cancel and release. The worker recalculates every hash. The page refuses stale, forged or repeated answers, and answers to a different question |
| `result.mjs` | `ml-result` | States: partial, selected, evaluated. A missing score needs a reason. Averages and the chosen combination are recalculated |
| `ledger.mjs` | `ml-ledger` | Every use of held-back rows, recorded before scoring. Entries are chained by hash. Reuse must be confirmed, and stays on the result |
| `model.mjs` | `ml-model` | Points to a model in the worker. A model trained on every row cannot claim a test score |
| `limits.mjs` | | Size limits, each marked measured (from ML02) or chosen |
| `base.mjs` | | Shared readers, hashing and versions |

## Rules for later packages

- **Read everything through its contract.** A reader returns a checked, frozen copy, or throws a `DataError` with an `ML_CONTRACT_` code.
- **Use the hashes.** `configHash`, `projectionFingerprint` and `splitFingerprint` say whether two things are the same. Do not compare them field by field.
- **Add a method through the capability record,** with evidence. Do not add method names to the contracts.
- **Do not raise a limit without browser evidence.** A method can set a lower one.

## How exact a split must be

- **Shuffled splits:** within one row of the size asked for.
- **Groups:** groups are never divided. The final test may be short only if no training group still fits in the gap, and over only if no held-back group could be returned. It may never be off by more than 10 percentage points; past that the data cannot support the request, and the person must be told.
- **Equal class shares:** each class is within one row of an even share, in the final test and in every fold. Each class appears in every part.
- **Time order:** the first scored moment is the cut. Everything that ends before it, less the gap, trains. Everything that starts at or after it is scored. Only rows in the gap, and groups with rows on both sides of a cut, may be left out. Folds follow the same rule and must be about equal blocks. After a straddling group drops out, take the cut again from the first row that is really scored. A fold may never hold less than half a block.
- **Final test in time order:** only rows that are really held back count. Rows left out never do. Moving the cut gives a fixed list of possible sizes; use the nearest one below or above the request. It must be within 10 percentage points of the request, both of all rows and of the rows that remain. If no cut can do that, the split is refused and the message says why. Never fall back to a weaker split.
- **Folds:** within one row of each other, or within the size of the largest group.

A builder that picks a share of the *groups* instead of the rows (such as scikit-learn's `GroupShuffleSplit`) can be refused here. Count rows.

### Which rows the percentage is of

The request is a share of **all eligible rows**: every row in the projection, including rows the split then leaves out. Rows removed earlier (by a filter or a missing target) are not eligible. When rows are left out, show both shares. `holdoutShare` works them out from the `rows` stored with every result:

| Share | Divided by |
|---|---|
| `ofEligible` | training + held back + left out |
| `ofRetained` | training + held back |

### Group and time roles

Giving a column the group or time role says that rows are related. A split must use every such role, and `rowsAreIndependent` cannot override that.

| Active roles | Splits allowed |
|---|---|
| None | `random`, `stratified`, both with `rowsAreIndependent` |
| Group | `grouped` |
| Time | `ordered` |
| Group and time | `grouped-ordered` |

Anything else is refused, with the split to use instead. To keep a column such as heat only for information, move it to `identifiers` or `excluded`. The contract cannot know that such a column marks related rows, so the screen should say so.

## What is left open on purpose

`checkCapabilities` returns `deferred` for what cannot be known yet. Deferred never means supported.

- `blanks-unknown`: no data was given. `readRequest` always has the data, so it is settled before a run starts.
- `encoded-size`: known only after fitting inside a fold. The worker must check it in every fold. The page checks the reported total again.

## Changing a contract

- Any change to the fields or their meaning needs a new `schemaVersion`. The integrator (role I) assigns it.
- To keep an old version readable, add its reader beside the new one and have it return the current form. Test it with a stored example of the old version.
- A version with no reader is refused, never guessed. A newer version is reported as newer.
- Prototype recipes from ML03 are not accepted. A test shows how one can be converted.

## Not supported in version 1

- More than 10,000 rows, 300,000 cells sent, or 840,000 cells after encoding
- Two or more targets, or a column with two roles
- Free code, import paths, model files or raw worksheet copies in any record
- Nested or repeated cross-validation, thresholds and prediction intervals. ML13 to ML16 can add these in a new version
- Dates as predictors

## Notes for the next packages

- **ML04** runs `readRequest` again inside the worker. Changing the account, project or worker must change `epoch`.
- **ML04** must check every `deferred` item in each fold, and stop with `UNSUPPORTED` if one fails.
- **ML04** builds `makeRunContext` before it moves the arrays, and gives it to `createRunTracker`.
- **ML04** must enforce the time limit itself. The contract only refuses a request for more time than was agreed. When `refusal` is set the run stays open, so the page must decide when to stop waiting.
- **ML04**'s worker must refuse a `ledgerEntry` it has already scored.
- **ML04** must keep in mind that `stop()` ends the run on the page at once, while the old worker may still be busy for a few seconds.
- **ML06** gets a result and a new ledger from `finishResult`. Save both in one step. On opening a project, use `isRecorded` to check that an evaluated result is in the ledger.
- **ML05 and ML06** should show both shares from `holdoutShare` when rows are left out, and explain a refused split with its message.
- **ML06** builds the projection and the split, and saves the ledger entry before the final test starts. If the page closes in between, close the open entry with no result. The rows still count as used.
- **ML06** should store split positions in a compact form. The contract holds plain lists.
- The ledger shows the order of events in one project. It does not prove that held-back rows are independent or were never seen elsewhere, and someone who can edit the whole project can rebuild it. The same data opened under another dataset ID is not noticed.
- The contracts check that scores are for the right rows and add up. They do not recalculate scores from predictions. The worker remains responsible for that.

## Reference data

- `small-ridge.json`: a made-up worksheet of 120 rows, with real scikit-learn splits, scores and predictions. `generate.py` rebuilds it exactly. The `ordered` split is row by row, and the `stratified` split holds back equal class shares, both from scikit-learn.
- `r1-capabilities.json`: example capability record based on the methods run in ML02. It is test data, not the product's catalog. One-hot has a `dense` setting because ML02 ran it both ways, and refuses blanks because ML02 did not test any.
