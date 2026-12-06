# PyPlot Section 1.3 — XML/Excel (D3) and Cross-Parser (D4) Security and Architecture Re-audit

**Status of this document.** This is an AI agent technical review (an AI reviewer in a separate context that did not write the code). It is **not** a human acceptance, sign-off, or owner approval.

**Relationship to earlier findings.** This audit is **replacement coverage** for the earlier findings SEC-09, SEC-10, SEC-12 and ARC-14. Their descriptions were not retained and cannot be recovered. This review does **not** verify, reproduce or close those IDs, and it does not guess what they said. It is a fresh audit of the same scope, and its findings use new IDs XS-01 … XS-17.

| Item | Value |
|---|---|
| Commit | `2de5c07` ("test(pyplot): update browser smoke to the renamed 'Text parsing options' section (ARC-12)") |
| Checkout | `/home/claude/wt/rev-2de5c07` (read-only; not modified) |
| Probes and fixtures | `/home/claude/reviews/xml-cross/probes/`, `/home/claude/reviews/xml-cross/fixtures/` |
| Runtime | Node v22.23.5 |
| Baseline | `node --test tests/pyplot-*.test.js` → **324 tests, 324 pass, 0 fail** (run in the checkout) |

All probes are run from `/home/claude/reviews/xml-cross`. By default they import the checkout through `REV=/home/claude/wt/rev-2de5c07`. Fixtures are rebuilt with `python3 -I probes/mkxlsx.py 1500`, `python3 -I probes/mk-structural.py`, `python3 -I probes/mk-tree.py` and `python3 -I probes/mk-names-rows.py <rows> <names>`. All workbooks are hand-written OPC XML that the scripts zip with `zipfile`.

---

## 1. Summary of findings

| ID | Severity | Area | Title |
|---|---|---|---|
| XS-01 | **Medium** | D3 resource exhaustion / spill and table discovery / cancellation | A 4 KB workbook with staggered full-width dynamic-array anchors blocks the parser thread for 41–50 s, and cancellation is not observed |
| XS-02 | **Medium** | D3 shared strings / cell text / resource exhaustion | Text from rich-text runs and `<v>` child elements builds up without a bound before the 32,767-character check (1.7 MB file → ~100 MB heap) |
| XS-03 | Low | D4 numeric precision | JSON reader silently rounds lexemes with exactly 17 significant digits; CSV typing rejects the same values |
| XS-04 | Low | D3 table discovery | Duplicate table `id`s produce duplicate location ids; the preview and the read resolve different tables |
| XS-05 | Low | D3 named ranges | A leading zero in `localSheetId` (`"1"` vs `"01"`) gets past the duplicate defined-name check |
| XS-06 | Low | D4 display/sanitisation | Workbook-derived labels and clipboard values keep bidi/format controls when shown (consistent with documented V-14, still open at this commit) |
| XS-07 | Low | D4 clipboard | The live clipboard path turns lone surrogates into U+FFFD without notice; clipboard-specific validation is not on the live path |
| XS-08 | Low | D3 resource exhaustion | Metadata parts are fully materialised as trees (up to 10⁶ nodes): 3 MB workbook → 114 MB heap |
| XS-09 | Low | D3 tables / resource | Every table part is parsed whatever the 256-location cap (5,000 tables → 7.9 s); `read()` of one table re-parses them all |
| XS-10 | Info | D3 tokenizer correctness | `]]>` in character data and comments ending `--->` / `<!--->` are accepted |
| XS-11 | Info | D3 relationship resolution | Valid percent-encoded or `#`/`?` internal targets, even on relationships the adapter never uses, reject the whole workbook |
| XS-12 | Info | D4 prototype hygiene | `plainData()` returns prototype-bearing objects despite the "prototype-free" contract |
| XS-13 | Info | D4 error sanitisation | The child's `.slice(0,300)` can split a surrogate pair; the parent accepts lone surrogates in failure text |
| XS-14 | Low (ARC) | D4 contract consistency | Unknown options and error codes differ per adapter; xlsx silently ignores unknown keys |
| XS-15 | Info (ARC) | Maintainability | Constants and helpers are duplicated; dead branch in the child failure mapping; unused export |
| XS-16 | Low (ARC, static) | D4 cleanup after failure | Post-registration rollback is fire-and-forget and leaves the retry-ledger key pointing at a deleted dataset |
| XS-17 | Info (ARC) | D4 error handling | Non-`DataError` failures collapse to `INVALID_SOURCE_DATA` (child) or `WORKER_FAILURE` (entry), losing the limit classification |

**Counts:** Critical 0 · High 0 · Medium 2 · Low 8 (incl. 2 ARC) · Info 7 (incl. 2 ARC).

**No formula, macro, script or external content was executed or fetched.** Every probe ran with `fetch`, `XMLHttpRequest`, `WebSocket` and `eval` trapped, and the trap log stayed empty. Unsupported parts that contain `<!DOCTYPE>` (external link, connections, macro sheet, ActiveX) did not make discovery fail, which shows they were never parsed (§3, D3-21).

---

## 2. Findings

### XS-01 — Medium — Spill/table router rebuild is quadratic × 16,384 columns; a 4 KB file blocks the thread for 41–50 s

- **Requirement:** D3 table and spill discovery; overall resource exhaustion; cancellation.
- **Location:** `pyplot/core/ingest/xlsx-adapter.mjs:471-479` (`rectRouter`), `:551` (each new spill anchor calls `spillRoute.add`, which sets `dirty=true`), `:552`; the same router serves tables at `:539-540,549`.
- **Description:** `rectRouter.at()` rebuilds a per-column bucket map whenever the active set changes or `dirty` is set. It loops over every column of every active rectangle, up to `MAX_COL` = 16,384. Spill rectangles come from the untrusted `<f t="array" ref>` and may be `A{n}:XFD1048576`. With N staggered anchors, each rebuild costs about i × 16,384 bucket insertions. The total is about 16,384·N²/2: 539 M Map operations for N = 256. All of the work happens inside one synchronous XML chunk, so `checkAbort`/`tick` (which run only between 64 KiB chunks) never run.
- **Reproduction:** `python3 -I probes/mk-structural.py`, then `node probes/p03-xlsx-structural.mjs xs-spill-16.xlsx xs-spill-64.xlsx xs-spill-256.xlsx` and `node probes/p15-spill-cancel.mjs`.
- **Actual:** 16 anchors 186 ms; 64 anchors 3,040 ms; **256 anchors 41,602 ms** (fixture size **4,183 bytes**). With an abort requested at 200 ms, the 200 ms timer could not fire until **50,302 ms**. The maximum event-loop stall was 50,302 ms, and only then did the call settle `ABORTED`.
- **Expected:** Discovery cost should be bounded by preview work (≤ 2,000 header columns and ≤ 200 body columns per collector; ≤ 256 locations). Cancellation should be observed within one bounded work unit.
- **Root cause:** Router buckets cover the full rectangle width, although `collector.offer` ignores every column past `left + PREVIEW.headerColumns`. Rebuilds are triggered per added spill. There is no work budget or yield inside the per-cell handler.
- **Impact:** A hostile workbook stalls import. In the browser the parent transport's 30 s idle watchdog terminates the child, so each attempt costs about 30 s of a CPU core and ends in `PREPARATION_TIMEOUT`. No data exposure. The table route has the same root cause: 255 staggered full-width tables would need 16,384 `tableColumn`s each. That variant was **not** built or run.
- **Recommended correction:** Clamp each routed rectangle's column span to `[firstColumn, firstColumn + PREVIEW.headerColumns)` (and its row span to the preview window) before bucketing. Replace full rebuilds with incremental add/remove, or with a sorted interval index. Count routing operations against a per-sheet budget and call `checkAbort` and yield every N cells inside the handler.

### XS-02 — Medium — Unbounded accumulation of run and `<v>` text before the cell-length check

- **Requirement:** D3 shared-string bounds, text-node limits, resource exhaustion.
- **Location:** `xlsx-adapter.mjs:235` (`if(cap)text+=e.text` across all `<r><t>` runs of one `<si>`), checked only at `:247` (`cellText` at `</si>`); `:424` (`v+=e.text` / `isText+=e.text` in worksheets), checked at `:406,411,412`. Also `:433-437`: `<v>` accepts arbitrary child elements, and text after each child is appended.
- **Description:** The XML reader bounds each *text node* (`maxTextLength` = 262,136). The adapter then joins unlimited numbers of text nodes, one per rich-text run, or split by child elements inside `<v>`, into one string. The 32,767-character cell limit is applied only once the closing tag is reached.
- **Reproduction:** `python3 -I probes/mkxlsx.py 1500`, then `node probes/p02-xlsx-amplification.mjs xs-sst-runs.xlsx` (and `xs-inline-runs.xlsx`, `xs-v-children.xlsx`). The fixtures are about 1.7 MB and expand to about 90 MB, under the ZIP ratio of 100 and the 200 MiB expansion ceiling.
- **Actual:** All three end `DATASET_LIMIT: Cell text exceeds 32,767 characters`, but only after about 3.3 s and a heap+external peak of **103 / 110 / 104 MB** (baseline 8 MB). The growth scales with the expanded part, up to the 200 MiB ceiling (≈ 200–400 MB of heap).
- **Expected:** Rejection as soon as the running length exceeds 32,767, with constant memory. `<v>` should reject child elements.
- **Root cause:** The limit is checked at the element end rather than at each append.
- **Recommended correction:** Check `text.length + e.text.length > MAX_CELL_TEXT` (before `_xHHHH_` decoding, using a conservative bound) inside each `text` handler and fail immediately. Reject any start element at depth ≥ 6 inside `<v>`, and unknown elements inside `<t>`.

### XS-03 — Low — JSON 17-significant-digit lexemes silently rounded (cross-parser inconsistency)

- **Requirement:** D4 numeric precision; unsafe coercion.
- **Location:** `pyplot/core/ingest/json-reader.mjs:108` (exactness checked only when `L.digits.length>17`, the value is subnormal, or > MAX_SAFE_INTEGER); compare `ingest/typing.mjs` `parseDecimal` (>15 digits must round-trip).
- **Reproduction:** `node probes/p11-json-precision.mjs`; end to end: `node probes/p06-stack.mjs` (case A).
- **Actual:** `0.30000000000000001` → `0.3`, `0.12345678901234567` → `0.12345678901234566`, `1.0000000000000001` → `1`, all accepted. Through the real stack a JSON import **registered `[0.3, 0.12345678901234566, 1]`**. The same lexemes in CSV were **rejected** ("more digits than a number can hold exactly"). An 18-digit lexeme in JSON is rejected `UNSUPPORTED_SOURCE`.
- **Expected:** One precision policy for all text-to-number paths. The reader's header promises "never silently lossy".
- **Root cause:** Off-by-one in the digit threshold. Seventeen digits are enough to identify any double, but not every 17-digit decimal is a double.
- **Recommended correction:** Apply check (c) whenever the lexeme has more than 15 significant digits, matching `typing.mjs`. Add regression cases for the lexemes above.

### XS-04 — Low — Duplicate table ids yield duplicate location ids; preview and read diverge

- **Requirement:** D3 table discovery; location contract.
- **Location:** `xlsx-adapter.mjs:321-326` (`id` is not checked for uniqueness within or across sheets); `:518` (`details[loc.id]`/`previews[loc.id]` overwritten); `:616` (`read` uses `tables.find(t=>t.id===…)`, which returns the first match).
- **Reproduction:** `node probes/p03-xlsx-structural.mjs tables` (fixture `xs-tables-dupid.xlsx`: three tables, all with `id="1"`).
- **Actual:** locations `["ws-1","table-1","table-1","table-1"]`, while `details` and `previews` hold one `table-1` entry (the last table). Reading `{table:{id:'table-1',name:'Tbl_3'}}` fails `INVALID_SOURCE_LOCATION: Table does not match the workbook`.
- **Expected:** Duplicate table ids rejected, or ids made unique (for example by part name). Every location id unique, and its preview matching what `read()` returns.
- **Impact:** The wizard shows Tbl_3's preview under Tbl_1's label. Header drift checks usually fail closed, but identical headers would import data different from the preview. Two tables cannot be selected.
- **Recommended correction:** Keep a workbook-wide `Set` of table ids and display names in `readTables`, and treat duplicates as `INVALID_SOURCE_DATA`. Alternatively, derive location ids from the normalised part name. Assert unique location ids in `discover()`.

### XS-05 — Low — Duplicate defined-name check bypassed by leading zeros in `localSheetId`

- **Requirement:** D3 named-range resolution (scopes).
- **Location:** `xlsx-adapter.mjs:302-305` (key uses the raw `localSheetId` string; `/^[0-9]{1,5}$/` allows `01`), `:622` (`read` returns the first matching name).
- **Reproduction:** `node probes/p03-xlsx-structural.mjs names` (fixture `xs-names.xlsx`).
- **Actual:** Two locations named `Loc` with the same scope (`name-10`, `name-11`, both scoped to `S2`) and different addresses. Reading `name-11` fails `Defined name address does not match the workbook`.
- **Expected:** Duplicate rejected (scope keyed by `Number(localSheetId)`), or leading zeros rejected.
- **Recommended correction:** Use `String(Number(localSheetId))` in the key, or require `/^(0|[1-9][0-9]{0,4})$/`.

### XS-06 — Low — Bidi/format control characters in workbook-derived labels and values reach the UI

- **Requirement:** D4 sanitisation of values later displayed; error/label sanitisation.
- **Location:** No display sanitiser on child-derived strings. `ingestion-protocol.mjs` `plainData` and `validateDiscovery` keep strings unchanged; `import-wizard-live.mjs:160-168` renders `l.label`, notes and `unresolved` names. Only failure messages are stripped (`ingestion-protocol.mjs:169`).
- **Reproduction:** `node probes/p06-stack.mjs` (case E, fixture `xs-bidi.xlsx`, sheet name `"Data‮slx.exe"`); `node probes/p13-clipboard.mjs` (case "bidi").
- **Actual:** The location label and sheet name come back from the real stack containing U+202E (`hasRLO:true`). Clipboard values keep U+202E. All sinks use `textContent` and no HTML injection was found.
- **Expected:** One display sanitiser (strip Cc/Cf, bidi overrides, U+2028/2029) applied to every child-derived string before rendering, with the stored data left unchanged.
- **Note:** This matches the documented verification finding V-14 (`docs/upskillsprint-plotly/audits/phase-1.3/PHASE_1_3_VERIFICATION_AUDIT.md:37`), which still appears unresolved at `2de5c07`. Impact is visual spoofing in the user's own wizard.

### XS-07 — Low — Live clipboard path silently replaces lone surrogates; clipboard contract code is not on the live path

- **Requirement:** D4 clipboard and manual entry; encoding validation.
- **Location:** `import-wizard-live.mjs:154` (`new Blob([text])`; UTF-8 encoding turns unpaired surrogates into U+FFFD); `delimited-adapter.mjs:319-325` (`checkText`: `isWellFormed`, 10 M limit and BOM handling are only reachable through `parseDelimitedText` and `describeDelimitedText`, which only tests use).
- **Reproduction:** `node probes/p13-clipboard.mjs`; contract path `node probes/p10-text-json.mjs` ("clipboard lone surrogate").
- **Actual:** In the live path, `"\uD800b"` is imported as `"�b"` with no diagnostic. The contract function rejects it (`Clipboard text contains an unpaired surrogate`). A pasted leading U+FEFF is reported as `bom:"utf-8"`.
- **Expected:** The same validation on both paths. Unpaired surrogates rejected (or at least reported) before Blob encoding.
- **Recommended correction:** Run `text.isWellFormed()` (and the NUL and length checks) in the wizard before creating the Blob. Better still, send clipboard text through one shared `checkText`. Delete the unused clipboard entry points or wire them in.

### XS-08 — Low — Metadata parts materialised as full trees (≤ 1,000,000 nodes)

- **Requirement:** D3 element/attribute limits; resource exhaustion.
- **Location:** `pyplot/core/ingest/xml-reader.mjs:267,271` (`maxNodes` default 1,000,000; every element kept, including unknown and `extLst` subtrees); `xlsx-adapter.mjs:156-162` (`readTree` for content types, rels, workbook and tables, 8 MiB each).
- **Reproduction:** `node probes/p01-xml-reader.mjs` (last line); `python3 -I probes/mk-tree.py && node probes/p05-tree-memory.mjs`.
- **Actual:** 4 MB of `<b/>` → 120 MB heap before `too many elements`. A 3.1 MB workbook whose `workbook.xml` holds 690,000 unknown elements is **accepted** with a **114 MB** heap peak.
- **Expected:** Memory proportional to what the adapter uses.
- **Recommended correction:** Let `createXmlTreeBuilder` skip (stream past) subtrees outside an allowlist of namespace and local names per part type. Lower `maxNodes` per part type (for example 70,000 for the workbook part, which bounds sheets, defined names and `workbookPr`).

### XS-09 — Low — All table parts parsed regardless of the location cap

- **Requirement:** D3 table discovery ("thousands of tables"); resource exhaustion.
- **Location:** `xlsx-adapter.mjs:314-329` (loops over every `table` relationship and calls `readTree` for each), `:536` (discovery), `:616` (`read()` for one table re-parses every table of the sheet).
- **Reproduction:** `node probes/p03-xlsx-structural.mjs tables` (fixture `xs-tables-5000.xlsx`).
- **Actual:** 5,000 tables: discovery succeeds in **7,931 ms** with 256 locations and 1 omitted (`omittedLocations` counts only one). The other 4,744 parsed tables are not reported as omitted.
- **Expected:** Stop parsing once no further table can become a location (or cap table parts per workbook). Report the real omitted count. In `read()`, parse only the target table.
- **Recommended correction:** Pass the remaining location budget into `readTables`. Count the extra relationships without parsing them. In `read()`, match on the relationship and part before parsing.

### XS-10 — Info — XML 1.0 well-formedness gaps (no security impact found)

- **Location:** `xml-reader.mjs` `TEXT` state (no `]]>` check) and `COMMENT` state (`:135-142`).
- **Reproduction:** `node probes/p01-xml-reader.mjs`. `<a>]]></a>`, `<a><!-- x ---></a>` and `<a><!---> x --></a>` are accepted. Every other conformance case in the probe passed (see D3-01…D3-11).
- **Correction:** Reject `]]>` in character data, and reject `-` immediately before `-->` and `<!--->`.

### XS-11 — Info — Relationship-target strictness rejects valid OPC targets, including on unused relationships

- **Location:** `xlsx-adapter.mjs:173` (rejects `%`, `?`, `#`), `:194` (resolves every internal target, whatever its type).
- **Reproduction:** `node probes/p03-xlsx-structural.mjs xs-rel-pct.xlsx xs-rel-unused-unsafe.xlsx`. `worksheets/sheet%31.xml` and an unused `urn:custom` relationship with `Target="a%20b.xml"` both give `INVALID_SOURCE_DATA: Unsafe relationship target`.
- **Assessment:** Fails closed, so it is safe, but some valid packages are refused. **Correction:** Resolve only the relationship types the adapter follows. Percent-decode part names per OPC (ECMA-376-2 §9.1.1) before normalisation, then apply the same checks.

### XS-12 — Info — `plainData()` returns prototype-bearing objects

- **Location:** `ingestion-protocol.mjs:83` (`return Object.assign({},out)`), despite the "prototype-free" comment at `:69`; consumed at `import-wizard-live.mjs:164` (`details[l.id]`).
- **Reproduction:** `node probes/p09-trust-boundary.mjs`. `details` has `Object.prototype`, and `details.toString` is a function. Own `__proto__` keys are rejected (no pollution).
- **Impact:** A location id such as `constructor` resolves an inherited function in the UI. No exploit found.
- **Correction:** Return the null-prototype `out`, or look up with `Object.hasOwn`.

### XS-13 — Info — Failure text can contain lone surrogates

- **Location:** `ingestion.worker.mjs:101` (`.slice(0,300)`); `ingestion-protocol.mjs:166-170`.
- **Reproduction:** `node probes/p09-trust-boundary.mjs`. A message of 299 × `x` plus 😀 is cut to a lone high surrogate, and the parent accepts it (`wellFormed:false`). C0, C1 and bidi controls are handled correctly. The child cannot claim `ABORTED`, `TIMEOUT`, `ACCESS_DENIED` or `IMPORTS_DISABLED`.
- **Correction:** Truncate by code point, and apply `toWellFormed()` (or reject) in `validateFailure`.

### XS-14 — Low (ARC) — Inconsistent option validation and error codes across adapters

- **Location:** `ingest/delimited-adapter.mjs:35-39` (`INVALID_CONFIGURATION`), `ingest/json-adapter.mjs:50-54` (`INVALID_SOURCE_LOCATION`; limits `DATASET_LIMIT`), `ingestion-service.mjs:14-17` (`INVALID_INGESTION_REQUEST`), `ingest/xlsx-adapter.mjs` `discover` and `read` (no allowlist).
- **Reproduction:** `node probes/p16-option-contracts.mjs`. xlsx accepts `{evil:1}` in both `discover` and `read`. CSV gives `INVALID_CONFIGURATION`; JSON gives `INVALID_SOURCE_LOCATION`. Bad limits give `DATASET_LIMIT` (JSON) or `INVALID_CONFIGURATION` (CSV).
- **Impact:** The workspace service filters options first, so this is not exploitable today. The adapter contract ("rejected, not ignored") is uneven, which is a maintenance risk once more callers exist.
- **Correction:** One shared option schema per format, and one error code for unknown or invalid options.

### XS-15 — Info (ARC) — Duplication and dead code

- Duplicated constants: Excel error list (`ingest/cells.mjs:14`, `ingestion-protocol.mjs:89`); child failure codes (`ingestion.worker.mjs:13`, `ingestion-protocol.mjs:161`); encodings and delimiters (`ingestion-service.mjs:19-20` vs `text-decoder.mjs`/`delimited-adapter.mjs`); column-letter conversion (`xlsx-adapter.mjs:43`, `ingestion-service.mjs:162`, `import-wizard-live.mjs:16`); limits hard-coded as literals (`import-wizard-live.mjs:23,26` `500001/5002000`; `delimited-adapter.mjs:13` `MAX_SOURCE_BYTES` vs `INGESTION_CEILINGS.maxSourceBytes`).
- Dead logic: `ingestion.worker.mjs:98`, where both arms of the nested ternary yield `'INVALID_SOURCE_DATA'`. Unused export: `xlsx-adapter.mjs` `toLocationDescriptor` (no references in `pyplot/` or `tests/`). Production-unused, test-only: `createDelimitedStream`, `tokenizeDelimited`, `parseDelimitedText`, `describeDelimitedText`, `parseJsonBytes`, `runIsolatedPreparation`. See XS-07: the clipboard functions being off the live path caused a contract gap.
- **Correction:** Import shared constants from one module, delete the dead branch and the unused export, and label test-only exports.

### XS-16 — Low (ARC, static analysis only — not reproduced) — Post-registration rollback is fire-and-forget

- **Location:** `ingestion-service.mjs:168-169`; `worker-service.mjs` `register` (the ledger `registrations` entry is not removed on `delete`).
- **Description:** If `bindConfigurationColumnIds` throws after a committed registration, the service calls `dispatch('delete')` inside `try{}catch{}`, which swallows any failure. The retry-ledger key still maps to the deleted id, so a retry with the same key fails `REGISTRATION_DELETED` instead of re-importing. A failure to delete is invisible.
- **Why not reproduced:** Forcing `bindConfigurationColumnIds` to fail would mean modifying the checkout or injecting into module internals, which this review does not do.
- **Correction:** Report rollback failure explicitly. Clear or tombstone the ledger key as part of the rollback (or perform binding before commit). Add a fault-injection test.

### XS-17 — Info (ARC) — Non-`DataError` failures lose classification

- **Location:** `ingestion.worker.mjs:97-101` (non-`DataError` → `INVALID_SOURCE_DATA` with a generic text); `worker-entry.mjs` (→ `WORKER_FAILURE`, "Worker operation failed").
- **Observation:** In `probes/p06-stack.mjs` case D, the harness child pool ran out (a harness artefact) and the workspace entry returned `WORKER_FAILURE: Worker operation failed`. This shows the generic mapping, and that no stack trace or source text leaked. A `RangeError` from string or heap growth (see XS-02 at larger scales) would likewise be reported as malformed data rather than a resource limit.
- **Correction:** Map `RangeError` and allocation failures to `DATASET_LIMIT` with a generic message.

---

## 3. Coverage table

Legend: **Pass** = tested and behaved as required (evidence given); **XS-nn** = finding; **Not tested** = with reason. "Suite" means the baseline run of `tests/pyplot-*.test.js` (324/324 pass) that this reviewer executed; tests named there are from that run.

### D3 — XML and Excel

| # | Scope item | Result | Evidence |
|---|---|---|---|
| D3-01 | XML tokenizer correctness (states, chunk boundaries, EOL, CDATA, attributes) | Pass / XS-10 | `p01`: 60 cases; chunk sizes 1–17 give output identical to whole-input parsing; CRLF/CR → LF; attribute whitespace normalisation; `]]]>` CDATA handled; malformed tags, unquoted attributes and `<` in values rejected. Gaps in XS-10 |
| D3-02 | Encoding: UTF-8 strictness | Pass | `p01`: invalid, overlong and encoded-surrogate UTF-8 → `invalid UTF-8`; repo fixture `adv-utf8.xlsx` rejected (`p03 legacy`) |
| D3-03 | BOM / UTF-16 | Pass | `p01`: UTF-8 BOM accepted; UTF-16LE BOM + `encoding="UTF-16"` accepted; BOM/declaration mismatch → `UNSUPPORTED_SOURCE`; UTF-16 without BOM → `UNSUPPORTED_SOURCE`; UTF-32 BOM rejected |
| D3-04 | Namespace handling | Pass | `p01`: unbound prefix, `xmlns:xml` rebinding, `xmlns:xmlns`, empty prefixed namespace and duplicate attributes after expansion all rejected; resolution of `{ns}local` checked; attributes object has null prototype |
| D3-05 | Element depth | Pass | `p01` 256 OK / 257 `DATASET_LIMIT`; repo `adv-deep.xlsx` rejected |
| D3-06 | Attribute counts and lengths, name length | Pass | `p01` 64/65 attributes; 65,537-character value; 257-character name; options above the hard cap rejected at construction |
| D3-07 | Text-node limits | Pass (per node) / XS-02 (across nodes) | `p01` 65,535 characters and char-ref expansion over the limit rejected; `p02` shows accumulation across nodes |
| D3-08 | Entity expansion / billion laughs | Pass | `p01` undeclared entity rejected; repo `adv-billion-laughs.xlsx`, `adv-entity.xlsx` rejected |
| D3-09 | DTD rejection | Pass | `p01` `<!DOCTYPE`, `<!doctype`; repo `adv-doctype.xlsx` |
| D3-10 | External entities | Pass | `p01` `SYSTEM` DTD rejected; no entity mechanism exists; traps empty |
| D3-11 | Processing instructions | Pass | `p01` PI in content, declaration not at offset 0, `xml-stylesheet`; repo `adv-pi.xlsx` |
| D3-12 | Character references | Pass | `p01` NUL, C0, surrogates, U+FFFE and above U+10FFFF rejected; valid refs (incl. astral) accepted in text and attributes |
| D3-13 | External relationships | Pass | `p03` `xs-external.xlsm`: `TargetMode="External"` counted (`externalRelationships:1`), never resolved; external sheet relationship → `Sheet relationship missing`; traps empty |
| D3-14 | Relationship target resolution / path normalisation / part lookup | Pass / XS-11 | `p03`: `../` escape, scheme, backslash rejected; absolute, `./…/../` and case-variant targets resolve correctly; repo `adv-traversal`, `adv-absolute-target` |
| D3-15 | Unsupported package parts (binary/xlsb, templates, add-ins, OLE) | Pass | `p03`: xltx, xltm, xlam and xlsb content types → `UNSUPPORTED_SOURCE`; xlsm declared as xlsx → mismatch rejected; repo `legacy-ole.xls` (CFB magic) rejected |
| D3-16 | Macro and active content | Pass | `p03` `xs-external.xlsm` (vbaProject.bin, ActiveX, OLE embedding present): `macroProject:true` note, parts not read; macro sheet in `<sheets>` reported `macrosheet`, unsupported |
| D3-17 | Shared-string bounds | Pass (index) / XS-02 | `p03` index out of range and negative index rejected; phonetic `rPh` text excluded; `_x0000_` → U+FFFD, `_xD800_` rejected |
| D3-18 | Styles / number-format bounds | Pass | `p03`/`p04`: 4,097 numFmts → limit; format code of 256 characters rejected; style index out of range rejected; 131,072 xfs OK / 131,073 → `Too many cell formats`; date format with locale prefix classified `datetime` |
| D3-19 | Sparse allocation / malicious `<dimension>` | Pass | `p03`: `<dimension ref="A1:XFD1048576">` ignored (used range A1); A1 + XFD1048576 discovery in 7 ms, 41 preview rows; whole-sheet read → `DATASET_LIMIT` before allocation |
| D3-20 | Merged cells | Pass (documented behaviour) | `p03` `xs-merged.xlsx`: merge metadata ignored; value only in the top-left cell (`[["m",null],[1,2]]`); nothing fabricated |
| D3-21 | Named ranges: scopes, hidden, built-ins, external refs, formulas in names | Pass / XS-05 | `p03 names`: `_xlnm.Print_Area` listed as built-in only; `[1]…` external, `INDIRECT`, `WEBSERVICE`, constant, 3-D, multi-area, `#REF!` and bad scope all unresolved with a reason; hidden name flagged `hidden:true` (still offered, labelled); whole-column name clipped to used range; `__proto__` name harmless |
| D3-22 | Table and spill discovery (incl. thousands of tables) | XS-01, XS-04, XS-09 | `p03`, `p15` |
| D3-23 | Cached formula values vs formulas | Pass | `p03`/`p06 C`: `WEBSERVICE` cell → cached `7`; uncached `NOW()` → `{uncached:true}`; error result `#DIV/0!`; formula text never surfaced; `formulasEvaluated:false`; traps empty |
| D3-24 | External links | Pass | `p03`: externalLink part (with DOCTYPE) and its `file:///etc/passwd` relationship never parsed; defined name `[1]Sheet1!$A$1` unresolved |
| D3-25 | Overall resource exhaustion | XS-01, XS-02, XS-08, XS-09 | ZIP ratio and expansion limits enforced (repo `adv-ratio.xlsx`; `p03` highly compressible xfs). 512 whole-column names × 200k rows: 3.3 s vs 1.1 s without names (`p14`), linear and progress-reporting, so no finding |
| D3-26 | No formula/macro/script/external execution or fetch | Pass | Traps in `p03` and `p06` recorded 0 calls; static scan of `ingest/*`, `ingestion*`, `zip-container`, `deflate-bounded` found no `fetch`, `import()`, `eval`, `Function`, `importScripts`, XHR, WebSocket or storage APIs |
| D3-27 | ZIP container internals (CRC, DEFLATE) | Not tested by this review | Outside D3/D4 module list; covered only by suite tests (`ZIP detects actual CRC mismatch…`, `bounded DEFLATE…`) |

### D4 — Cross-parser

| # | Scope item | Result | Evidence |
|---|---|---|---|
| D4-01 | Input size limits | Pass | Source ≤ 50 MiB checked in service, adapters and policy; clipboard 10 M (contract path, `p10`); JSON per-limit checks (`p10`) |
| D4-02 | String / cell / field limits | Pass | `p10`: CSV field 32,768 → limit; JSON string/key limits; 2,001 CSV columns, 2,001 JSON members or record keys → limit |
| D4-03 | Metadata limits | Pass (by code path) | `p10` 1,700 × 600-character headers hit the per-field limit first; header metadata budget at `delimited-adapter` Assembler (code read) |
| D4-04 | Nesting limits | Pass | `p06 B`/`p10`: JSON depth 65 → `DATASET_LIMIT`; nested values rejected unless `json-text`; 500k containers 31 MB / 117 ms |
| D4-05 | Prototype pollution | Pass / XS-12 | `p06 B`: JSON keys and CSV headers `__proto__`, `constructor`, `toString` become ordinary columns, no pollution; `p09` own `__proto__` key rejected; JSON path `/__proto__` not found |
| D4-06 | Duplicate keys | Pass | `p06 B`/`p10`: duplicate JSON key rejected (also for >16 members via Set); duplicate CSV headers reported as indices |
| D4-07 | Numeric precision | XS-03 | `p06 A`, `p11` |
| D4-08 | Unsafe coercion | Pass | CSV/clipboard produce text only; typing is explicit (`p06 A` rejects over-precise text; booleans need `true`/`false`); `-0` preserved (`p10`) |
| D4-09 | Formula-injection prevention for displayed/exported values | Pass (no export path exists) | `p06 C`: `=HYPERLINK…`, `+1+1`, `-2+3`, `@SUM`, DDE strings stored verbatim as text, nothing evaluated; repository contains no export feature in scope (docs defer neutralisation to future export: `DATASET_CORE.md:23`) — any future export must add it |
| D4-10 | Error-message sanitisation / leakage of source content | Pass / XS-13, XS-17 | `p06 D`: CSV, JSON and NUL errors give only positions, never the secret value; typing errors include the configured column name (source-derived header, truncated to 64 characters, `p07`); C0, C1 and bidi stripped (`p09`) |
| D4-11 | Worker isolation | Pass | Child module imports only parser, protocol and typing modules (static); fixed-module factory; one child per task, terminated in `finish` (stack harness uses a fresh child per operation) |
| D4-12 | Authorization and session/workspace isolation | Pass | `p12`: user switch → in-flight request `STALE_SESSION`, old worker closed, new worker for the new user; role downgrade → `STALE_SESSION`, then `ACCESS_DENIED`; returning user gets a fresh worker; suite tests `role revocation and RPC error destroy worker`, `retry ledger … isolated per worker` |
| D4-13 | Atomic registration; cleanup after failure, cancellation, revocation | Pass / XS-16 (static) | `p06 F`: invalid row 19,000 after batches already sent → 0 datasets; cancel at about 25 % → `ABORTED`, 0 datasets; fresh import afterwards works (300,000 rows); suite tests `late cancellation does not undo a committed registration`, `cancellation during cooperative registration…`, `revocation during discovery discards the result…` |
| D4-14 | Production activation gate (`dataset.worker.mjs`) | Pass | `p08`: discover/import → `IMPORTS_DISABLED`, including with a forged `importsEnabled` flag; `Worker` constructed 0 times; disabled child replies `disabled` and closes; `attachWorker` default and `importsEnabled:"true"` (string) stay disabled |
| D4-15 | Untrusted messages cannot reach qualification-only paths | Pass | `p08`: `prepareInternal`, `enableImports`, `__proto__`, `constructor`, `preview`, `analysis` → `UNKNOWN_OPERATION`; non-cancellable source operations → `INVALID_MESSAGE`; `p09`: request schema rejects extra keys, class instances and an unknown format |
| D4-16 | CSV/TSV decoding (UTF-8/16, BOM conflicts, windows-1252, NUL) | Pass | `p10`: BOM/encoding conflict rejected; UTF-16LE BOM decoded; BOM-less UTF-16 → NUL error; lone UTF-16 surrogate rejected; byte-at-a-time BOM split OK; windows-1252 maps C1/ESC (kept as data) |
| D4-17 | Clipboard and manual entry | XS-07 | `p13`; manual entry builds a JSON array of arrays (suite `revocation during discovery…; manual entry builds…`) |
| D4-18 | Child-supplied discovery/failure validation | Pass / XS-12, XS-13 | `p09` |
| D4-19 | Typing per format (temporal, durations, zones) | Not tested in depth | Only paths touched by `p06` (number/text/mixed) were exercised; temporal conversion is covered by suite tests `pyplot-ingest-typing`/`pyplot-temporal`, which this review did not audit separately |

### Architecture pass

| Topic | Result |
|---|---|
| Contract consistency between modules | XS-14, XS-07, XS-04 |
| Duplicated logic / dead code | XS-15 |
| Error-handling consistency | XS-17, XS-13, XS-16 |
| Maintainability | Modules are small and focused, but dense one-line style (`xlsx-adapter.mjs` handler switches) makes depth/state bugs such as XS-02 hard to spot; recommend unit tests for per-append bounds and explicit depth-state tables |

---

## 4. Tests actually run

| Command (cwd `/home/claude/reviews/xml-cross` unless noted) | Purpose |
|---|---|
| `node --test tests/pyplot-*.test.js` (cwd checkout) | Baseline: 324/324 pass |
| `node probes/p01-xml-reader.mjs` | Tokenizer conformance and limits |
| `node probes/p02-xlsx-amplification.mjs <fixture>` | XS-02 |
| `node probes/p03-xlsx-structural.mjs [fixtures…\|tables\|names\|legacy]` | Structural D3 coverage, XS-01/04/05/09/11 |
| `node probes/p04-xf.mjs` | cellXfs cap |
| `node probes/p05-tree-memory.mjs` | XS-08 |
| `node probes/p06-stack.mjs` | Real-stack D4 coverage, XS-03/06 |
| `node probes/p07-debug-worker-failure.mjs` | Error text on the typing path |
| `node probes/p08-activation-gate.mjs` | Production gate |
| `node probes/p09-trust-boundary.mjs` | Protocol validation, XS-12/13 |
| `node probes/p10-text-json.mjs` | CSV/decoder/clipboard/JSON edge cases |
| `node probes/p11-json-precision.mjs` | XS-03 |
| `node probes/p12-session.mjs` | Session isolation |
| `node probes/p13-clipboard.mjs` | XS-07 |
| `node probes/p14-names-rows.mjs <fixtures>` | Defined-name routing cost |
| `node probes/p15-spill-cancel.mjs` | XS-01 cancellation latency |
| `node probes/p16-option-contracts.mjs` | XS-14 |

The checkout at `/home/claude/wt/rev-2de5c07` was not modified. Nothing was committed or pushed.

---

## 5. 2026-12-06 remediation and current-head re-audit

This section preserves the historical review while recording remediation code commit `9b0707ebe320d0dbb546a7878c3da4870d9f1c06` following arrival head `c4e6b77576186f307f154827f1909e1b84489f2d`.

| ID | Current disposition | Evidence / remaining gate |
|---|---|---|
| XS-01/02/04/05/09/14 | Implemented and native-tested | XLSX focused suite 16/16 and full suite pass. Generated structural/amplification fixtures remain unavailable for a complete replay. |
| XS-03 | Tested | Precision probes reject unsafe rounding, overflow, underflow and unsafe integers. |
| XS-06/07 | Tested | Clipboard surrogate rejection occurs before Blob construction; display controls remain value-safe. |
| XS-08 | Tested | Generic XML tree default is 100,000 nodes; XLSX metadata parts are capped at 50,000. XML regression and probe pass; browser memory remains. |
| XS-10 | Tested with corrected standard interpretation | Literal `]]>` rejects across chunks; triple-hyphen comments reject. `<!---> x -->` is valid XML and is intentionally accepted, correcting the earlier report's expectation. |
| XS-11 | Tested | Valid percent-encoded UTF-8 targets resolve for followed relationship types; malformed encoding, encoded separators, traversal and schemes reject. Unused relationship targets are inert. |
| XS-12 | Tested | Plain discovery/details/preview objects retain null prototypes; protocol and trust-boundary probes pass. |
| XS-13 | Tested | Failure messages remain well-formed after truncation. |
| XS-15 | Partially remediated | Worker failure normalization is centralized; residual historical duplication is non-blocking but remains technical debt. |
| XS-16 | Tested | Existing rollback/retry-ledger tests pass; late CRC real-stack failure additionally proves no partial publication. |
| XS-17 | Tested | Shared normalization maps allocation-like `RangeError` to `DATASET_LIMIT` and unexpected exceptions to generic worker failure. |

Current native evidence: XLSX 16/16, ingestion stack 10/10, and full PyPlot 358/358. Portable XML, trust-boundary, precision, session, activation, text/JSON and clipboard probes pass. Generated fixtures, browser parity and independent human acceptance remain open.
