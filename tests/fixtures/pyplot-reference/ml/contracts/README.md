# ML01: ML Studio contracts

The agreed formats for ML Studio, in `pyplot/core/ml/contracts/`. They check and describe data. They do not build splits, train, score, start a worker or draw anything, and nothing in PyPlot uses them yet.

| File | Contract | Main rules |
|---|---|---|
| `config.mjs` | `ml-config`, `ml-layout` | Data version, roles, split, steps, measure and search. One role per column. Shuffled splits need the person to confirm that rows are independent. Screen layout is separate and cannot change a result |
| `projection.mjs` | `ml-projection` | Typed columns with row labels. Blanks, invalid values and detection limits stay marked. Every left-out row is counted |
| `split-plan.mjs` | `ml-split-plan` | Proves that a split has no overlap, no shared group, correct time order and gap, and full coverage |
| `capabilities.mjs` | `ml-capabilities` | What a runtime has browser proof for. The only catalog |
| `messages.mjs` | Protocol 1 | Run, final test, cancel and release. The worker recalculates every hash. The page refuses stale, forged or repeated answers |
| `result.mjs` | `ml-result` | States: partial, selected, evaluated. A missing score needs a reason. Averages and the chosen combination are recalculated |
| `ledger.mjs` | `ml-ledger` | Every use of held-back rows, recorded before scoring. Entries are chained by hash |
| `model.mjs` | `ml-model` | Points to a model in the worker. A model trained on every row cannot claim a test score |
| `limits.mjs` | | Size limits, each marked measured (from ML02) or chosen |
| `base.mjs` | | Shared readers, hashing and versions |

## Rules for later packages

- **Read everything through its contract.** A reader returns a checked, frozen copy, or throws a `DataError` with an `ML_CONTRACT_` code.
- **Use the hashes.** `configHash`, `projectionFingerprint` and `splitFingerprint` say whether two things are the same. Do not compare them field by field.
- **Add a method through the capability record,** with evidence. Do not add method names to the contracts.
- **Do not raise a limit without browser evidence.** A method can set a lower one.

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
- **ML04** must keep in mind that `stop()` ends the run on the page at once, while the old worker may still be busy for a few seconds.
- **ML06** builds the projection and the split, and saves the ledger entry before the final test starts. If the page closes in between, close the open entry with no result. The rows still count as used.
- **ML06** should store split positions in a compact form. The contract holds plain lists.
- The ledger proves the order of events in one project. It cannot prove that rows were never seen elsewhere, and someone who can edit the whole project can rebuild it.

## Reference data

- `small-ridge.json`: a made-up worksheet of 120 rows, with real scikit-learn splits, scores and predictions. `generate.py` rebuilds it exactly.
- `r1-capabilities.json`: example capability record based on the methods run in ML02. It is test data, not the product's catalog.
