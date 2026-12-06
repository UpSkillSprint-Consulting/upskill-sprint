# DEFLATE / ZIP Security Qualification — PyPlot browser import pipeline

**This is a technical review by an AI agent. It is not human acceptance.** An AI agent wrote this review in a separate context. It did not write the code under review. The owner or a human security reviewer still has to accept or reject the import activation gate (SEC-08).

- Code: read-only checkout `/home/claude/wt/rev-2de5c07`, commit `2de5c07`. Files: `pyplot/core/deflate-bounded.mjs`, `pyplot/core/zip-container.mjs`, `pyplot/core/ingestion-policy.mjs`, and the caller `pyplot/core/ingest/xlsx-adapter.mjs` (`inspect`, `streamPart`). The checkout was not modified (`git status` is clean). The existing 17 tests pass.
- Environment: Node 22.23.5 (bundled zlib 1.3.1). Python 3.13.18 (zlib runtime 1.3.1.zlib-ng). Linux, 2 vCPU. All timings are wall-clock on this machine. A browser on a slower device will scale them.
- All probes, corpora and raw results are in `/home/claude/reviews/deflate-zip/` (`scripts/`, `corpus/`, `results/`).
- Owner-approved ceilings checked: source 50 MiB; expanded 200 MiB; 10,000 entries; 100:1 ratio for entries of 1 MiB or more; 64 KiB output chunk; 32 KiB window; 300 s task deadline; 30 s idle.

## 1. Summary

| Area | Tests run | Result |
|---|---|---|
| D1 differential corpus, seed 20261205 | 19,276 streams (178.9 MB in, 392.6 MB of output verified) | 9,537/9,537 valid streams decoded byte-identically. 0 wrong outputs, 0 false rejects, 0 accepted wrong declared sizes, 0 non-DataError exceptions, 0 chunk-ownership violations. 120 accepted where zlib rejects (all HDIST 31/32, see DZ-02) |
| D1 differential corpus, seed 7777 | 19,253 streams (171.2 MB in, 376.9 MB out) | Same pattern: 9,523/9,523 identical. 120 HDIST 31/32 divergences. Nothing else |
| Independent third decoder (puff-style, `scripts/puff_permissive.py`) | Agreed with zlib on 2,675 of 2,675 sampled valid cases. Checked all 240 divergences | All 240 bounded-decoder outputs match a correct RFC 1951 decode (sha256) |
| D1 adversarial CPU / cancellation | 14 measurements | Empty-block floods and match floods are cheap. **Dynamic-header flood costs 1.76 µs per input byte, 32x zlib (DZ-01)**. Cancel latency under 1 ms. Deadline fires |
| D2 crafted archives | 147 archives × 2 read routes, plus a Python `zipfile` cross-check | 129 pass, 16 informational, 2 flagged (native-route error type, DZ-05) |
| D2 lifecycle / concurrency / policy | 36 probes | 36 pass |
| D2 mutation fuzz | 20,000 mutated archives | 0 non-DataError exceptions. Maximum 26.6 ms per case. 1,122 accepted: 1,107 identical to Python `zipfile`, 0 different, 15 that Python refuses only because of the "version needed" field (DZ-08) |

**Findings by severity:** Critical 0 · High 0 · Medium 1 · Low 4 · Info 4

| ID | Sev | One line |
|---|---|---|
| DZ-01 | Medium | Building dynamic Huffman tables uses full `1<<maxLen` tables, so a valid 48 MB zero-output stream costs 84.6 s to decode (zlib: 2.66 s) and 174.8 s through `readZipEntryCandidate`. Only the parent's 300 s / 30 s limits stop it |
| DZ-02 | Low | HDIST 31/32 (`nd>30`) is accepted where zlib and the native `DecompressionStream` route reject. This is a parser differential between the two routes |
| DZ-03 | Low | The worker-side deadline is a hardcoded 300 s **per entry**, with no idle check and no aggregate across entries or passes. The overall limit comes only from the parent transport |
| DZ-04 | Low | Expanded-size accounting is per archive handle. The two-pass worksheet read re-inspects the archive and gets a fresh 200 MiB budget, so up to about 400 MiB is decoded per import |
| DZ-05 | Low | The native route `readZipEntry` lets a raw `TypeError` (`Z_DATA_ERROR`) escape on corrupt deflate data instead of a `DataError` |
| DZ-06 | Info | Hidden-data channels remain: unknown extra fields, file comments and the EOCD comment (up to 64 KiB each). Some confusing filename characters are accepted (bidi override, zero-width, C1, trailing dot or space) |
| DZ-07 | Info | `inspectBoundedZip` throws synchronously when the policy clamp fails, instead of returning a rejected promise |
| DZ-08 | Info | The "version needed to extract" field is not validated |
| DZ-09 | Info | The candidate route delivers unverified bytes (600,000 B in the probe) before the CRC failure. This is safe only because the transport calls `stage.discard()` on failure |

## 2. Findings

### DZ-01 — Medium — CPU amplification in dynamic Huffman table construction
- **Requirement:** D1 CPU exhaustion; empty-block floods / cooperative fairness; deadline 300 s / idle 30 s.
- **Location:** `pyplot/core/deflate-bounded.mjs:14-30` (`tree()`: `new Int16Array(1<<max)`, `fill(-1)`, replicate every code across the full table), called twice per dynamic block from `:53`; block budget at `:60` (1,000,000 blocks per stream).
- **Description:** Each dynamic block allocates and fills a direct-lookup table of `2^maxLen` entries for the literal tree and again for the distance tree. That is up to 2 × 32,768 entries plus 128 KiB of allocation, for a header that can be 48 bytes. The stream needs no output, so the ratio check never applies (declared size 0), and it is a **valid** stream: zlib accepts it.
- **Reproduction:**
  - `python3 -I scripts/gen_adversarial.py corpus/adversarial`, then `node --expose-gc scripts/perf_probe.mjs /home/claude/wt/rev-2de5c07 corpus/adversarial results/perf_probe.json`
  - `node --expose-gc scripts/perf_probe2.mjs /home/claude/wt/rev-2de5c07 corpus/adversarial results/perf_probe2.json` (run from `/home/claude/reviews/deflate-zip`)
- **Measured:**
  - 999,999 blocks of 48 bytes (48.0 MB, under the 50 MiB source limit): decoder alone **84,588 ms = 1,762 ns per input byte**. 100,000 blocks: 1,681 ns per byte, so the cost is linear.
  - Node zlib on the same 48 MB: **2,656 ms (55 ns/B)**, so the bounded decoder is about 32x slower.
  - The same input split into two ZIP entries and read through `readZipEntryCandidate`: **174,821 ms** with 0 output bytes.
  - The largest event-loop gap stayed at 47–50 ms, so the decoder remains cooperative.
- **Expected:** worst-case CPU per input byte within a small constant of a reference inflater, or a work budget that fails fast with INVALID_SOURCE_DATA.
- **Actual:** a single 50 MiB upload can keep a worker core busy for a large fraction of the 300 s budget on this machine. On a 2–4x slower client the decoder-only figure alone would pass 300 s.
  - The zero-output form ends at the parent's 30 s idle timer (`ingestion-transport.mjs:29-30`), so the user sees PREPARATION_TIMEOUT rather than an invalid-file error.
  - Reasoned but **not measured**: a variant that emits one 64 KiB chunk every few hundred blocks would keep sending progress messages and could reach the full 300 s.
- **Root cause:** single-level full tables sized by the longest code length, with no bound on table-build work per input byte.
- **Correction (pick one or combine):**
  1. Use two-level tables, as zlib does: a 9-bit root for literals and 6-bit for distances, plus sub-tables. This caps the build at about 1–2 K entries per tree.
  2. Add a table-work budget. For example, abort when the sum of `2^max` over all trees is more than k × input bytes, or more than N in total.
  3. Reuse the table when the new block's lengths are identical to the last block's.

  Re-measure the flood after the change. The target is within about 3x of zlib.

### DZ-02 — Low — HDIST 31/32 accepted (parser differential against zlib)
- **Requirement:** D1 differential, never accept where the reference rejects; tree-count validation.
- **Location:** `pyplot/core/deflate-bounded.mjs:44` (`if(nl>286||nd>32)`).
- **Description:** RFC 1951 lets the 5-bit HDIST field encode 1–32 distance codes, but only codes 0–29 are meaningful. zlib, and therefore browser `DecompressionStream` (the native `readZipEntry` route), rejects `ndist>30` with "too many length or distance symbols". The bounded decoder accepts it. If the lengths for codes 30/31 are non-zero, they also count in the Kraft completeness check.
  - The decoder does still reject *use* of distance symbols 30/31 (60/60 `C_dist_symbol_30_31_used` cases per seed) and of literal/length symbols 286/287 (`C_lit_symbol_286_287_used`, `C_fixed_286_287_used`; all rejected).
- **Reproduction:** `python3 -I scripts/gen_deflate_corpus.py corpus/deflate 20261205`, then `node scripts/diff_deflate.mjs /home/claude/wt/rev-2de5c07 corpus/deflate/corpus.bin results/diff_deflate.json 5`. See categories `C_hdist_31_32_unused` and `C_hdist_32_with_30_31_lengths_unused` (120 per seed, 240 total). `python3 -I scripts/puff_permissive.py corpus/deflate/corpus.bin results/diff_deflate.json` confirms that the outputs are the correct RFC decode.
- **Expected:** reject, matching zlib. **Actual:** accepted, with correct output.
- **Impact:** no memory-safety or wrong-output effect. The same archive is accepted or rejected depending on which route reads it, which weakens "zlib-equivalent" claims and differential testing.
- **Correction:** `if(nl>286||nd>30)fail('invalid tree counts')`. Add the two corpus categories as regression tests.

### DZ-03 — Low — Decoder-side deadline is per entry, hardcoded, and has no idle check
- **Requirement:** overall task deadline 300 s, idle 30 s; cancellation and deadline enforcement.
- **Location:** `pyplot/core/zip-container.mjs:90-91` (`performance.now()+300000`, recomputed inside every `readEntry` call).
- **Description:** each entry read gets a fresh 300 s budget. The value does not come from `INGESTION_CEILINGS.maxMs` / `idleMs`, and there is no idle check. An archive with N slow entries, or the second pass in DZ-04, is bounded on the worker side only by N × 300 s. The task-level limit is enforced only by the parent (`ingestion-transport.mjs:29-30`, `child.terminate()`).
- **Reproduction:**
  - The deadline itself works: the clock-skew probe in `scripts/perf_probe.mjs` produces `TIMEOUT` 110.9 ms after a 300,001 ms jump.
  - The two-entry flood in `scripts/perf_probe2.mjs` ran 174.8 s in total, with no worker-side aggregate limit.
- **Expected:** one task deadline and idle budget shared across all entries and passes. **Actual:** a per-entry constant.
- **Correction:** pass an absolute task deadline (start + maxMs) and an idle budget from the adapter context into `readZipEntryCandidate`. Take both from `INGESTION_CEILINGS`.

### DZ-04 — Low — Aggregate expansion budget renewed by re-inspection (two-pass reads)
- **Requirement:** aggregate expanded-size and resource accounting (200 MiB).
- **Location:** `pyplot/core/ingest/xlsx-adapter.mjs:636` (`await inspect(ctx); // each ZIP entry is readable once per archive handle`). Accounting is held per handle at `zip-container.mjs:51`.
- **Description:** the 200 MiB budget belongs to one archive handle. When the used range is needed, the adapter calls `inspect` again and reads the worksheet a second time. A worksheet up to the full budget is therefore decoded twice, and the parts read in the first pass are not counted against the second.
- **Evidence:** code reading only. The per-handle limit itself was measured: 200 × (1 MiB−1) entries read fully in 6.5 s, and 201 such entries are rejected with "ZIP expansion limit" (`perf_probe2.mjs`, `zip_harness.mjs` cases `aggregate_200_exempt_entries` / `aggregate_201_exempt_entries`). The adapter end-to-end path was not run.
- **Expected:** at most 200 MiB of decoding per import task. **Actual:** up to about 400 MiB.
- **Correction:** keep a task-level expanded-bytes counter in `ctx` that spans re-inspections, or let one handle allow a counted second read of a specific entry.

### DZ-05 — Low — Native route leaks a non-DataError on corrupt deflate data
- **Requirement:** failure propagation.
- **Location:** `pyplot/core/zip-container.mjs:105-108`. Errors from `reader.read()` on the `DecompressionStream` are rethrown unchanged at `:119`.
- **Reproduction:** `node scripts/native_error_probe.mjs /home/claude/wt/rev-2de5c07 corpus/zip/ratio_1MiB_at_100.zip` prints `{"ctor":"TypeError","code":"Z_DATA_ERROR","message":""}`. Also seen on `aggregate_2x70MiB_inspect_only` in `results/zip_corpus.json`.
- **Expected:** `DataError('INVALID_ZIP', …)`. **Actual:** `TypeError` with an empty message. The archive is still correctly invalidated afterwards.
- **Impact:** the xlsx adapter uses only the candidate route, so this is not reachable from that route today. Any caller that maps errors by `DataError.code` would misclassify it.
- **Correction:** wrap the native read loop so that any non-`DataError` other than ABORTED becomes `INVALID_ZIP: Deflate stream invalid`.

### DZ-06 — Info — Hidden-data channels and confusable filenames permitted
- **Location:** `zip-container.mjs:11` (`nameOf`) and `:12` (`extras`). The EOCD comment is accepted at `:23`.
- **Observed (crafted cases, all accepted):**
  - Metadata channels: `hidden_in_local_extra` (4,000-byte unknown extra), `hidden_in_central_comment`, `hidden_in_eocd_comment` (60,000-byte comment beginning with `PK\3\4`), `comment_max_65535`.
  - Filenames: `pathinfo_bidi_override` (U+202E), `pathinfo_zero_width`, `pathinfo_C1_control_NEL`, `pathinfo_trailing_dot`, `pathinfo_trailing_space`, `pathinfo_windows_device` (`CON`), `pathinfo_fullwidth_a`, `dup_fullwidth` (`Ａ.xml` and `A.xml` coexist).
- **Impact:** nothing is extracted to a filesystem, and the adapter looks parts up through the same NFC + uppercase key, so there is no traversal or lookup confusion. The data-region check (no gaps or overlaps) does hold.
  - These are polyglot / smuggling surfaces, plus display spoofing if part names are ever shown in the UI.
  - Duplicate detection also fails closed on `ß`/`SS` and `ı`/`I` (case `dup_sharp_s` rejected).
- **Correction (optional):**
  - Reject Unicode categories Cc, Cf and bidi controls in names.
  - Reject unknown extra-field IDs, or cap their total size.
  - Cap or reject non-empty archive and file comments for OPC packages.

### DZ-07 — Info — Synchronous throw from `inspectBoundedZip`
- **Location:** `zip-container.mjs:5`. `constrainArchive` runs synchronously before the async `inspectZip`.
- **Observed:** for options above the ceilings, `inspectBoundedZip(...)` throws `DataError('DATASET_LIMIT')` synchronously. The first `scripts/zip_lifecycle.mjs` run flagged 7 probes because of this. Wrapped in an async function, all 7 pass. Callers that `await` inside `try` are unaffected; `.catch()`-style callers would miss the error.
- **Correction:** make `inspectBoundedZip` `async`.

### DZ-08 — Info — "Version needed to extract" not validated
- **Evidence:** in the 20,000-case fuzz, 15 accepted archives are refused by Python `zipfile` only with `NotImplementedError: zip file version 25.5 / 7.5 / …`. Their contents otherwise agree (`results/zip_fuzz_pycheck.json`).
- **Correction (optional):** reject `versionNeeded > 20` (no ZIP64 or encryption features are supported anyway).

### DZ-09 — Info — Unverified bytes are delivered before the CRC verdict
- **Location:** `zip-container.mjs:98-101`. `onChunk` receives data before the CRC and size are compared.
- **Evidence:** the lifecycle probe delivered 600,000 bytes, then failed with "ZIP size or CRC mismatch".
- **Impact:** safe in the current pipeline only because the parent calls `stage.discard()` on failure (`ingestion-transport.mjs:27`, `finish`), and the comment at `zip-container.mjs:72` says so. Any new consumer must stage and discard the same way.
- **Correction:** keep this as a documented contract. Consider a test that asserts the stage is discarded after a CRC failure.

## 3. Measured performance (adversarial)

Source: `results/perf_probe.json` and `results/perf_probe2.json`. All decoder runs used cooperative mode. "Max sync slice" is the longest single `next()` call.

| Input | In bytes | Out bytes | Time | ns/in byte | ns/out byte | Max sync slice |
|---|---|---|---|---|---|---|
| 999,999 empty fixed blocks | 1.25 MB | 0 | 59.4 ms | 47.5 | – | 4.6 ms |
| 1,000,001 empty fixed blocks | 1.25 MB | 0 | 68 ms, rejected "block limit" | 54.4 | – | 12.1 ms |
| 999,999 empty stored blocks | 5.0 MB | 0 | 72.2 ms | 14.4 | – | 8.5 ms |
| 100,000 dynamic 15-bit-tree headers | 4.8 MB | 0 | 8,067 ms | 1,681 | – | 26.0 ms |
| **999,999 dynamic 15-bit-tree headers** | **48.0 MB** | 0 | **84,589 ms** | **1,762** | – | 23.6 ms |
| Same stream, Node zlib | 48.0 MB | 0 | 2,656 ms | 55 | – | – |
| 258-byte matches at dist 1 (byte path) | 1.32 MB | 200 MiB | 4,240 ms | 3,210 | 20.2 | 47.0 ms |
| 258-byte matches at dist 7 | 1.42 MB | 200 MiB | 2,488 ms | 1,749 | 11.9 | 6.6 ms |
| 258-byte matches at dist 258 (bulk path)¹ | 2.03 MB | 200 MiB | 129 ms | 64 | 0.62 | – |
| Stored blocks, 48 MiB payload | 50.3 MB | 48 MiB | 978 ms | 19.4 | 19.4 | 16.2 ms |
| Huffman-only random, 48 MiB | 50.3 MB | 48 MiB | 920 ms | 18.3 | 18.3 | 8.2 ms |
| Level-9 text-like, 48 MiB | 0.31 MB | 48 MiB | 53.6 ms | 173 | 1.07 | 4.9 ms |

¹ The dist-258 row in `perf_probe.json` comes from a probe whose buffer was too small, so that stream was truncated and rejected. It was corrected and re-measured in `perf_probe2.json`, which is the figure shown here.

ZIP-level measurements (`readZipEntryCandidate`, Node event loop):

| Probe | Result |
|---|---|
| Abort at 500 ms during a 48 MB header flood | ABORTED, **cancel latency 0.64 ms**, largest event-loop gap 47.7 ms, 0 bytes delivered |
| Abort at 200 ms during an empty-fixed flood | ABORTED, cancel latency 0.15 ms, largest gap 1.8 ms |
| Deadline: clock moved forward 300,001 ms at t = 100 ms | `TIMEOUT` "ZIP candidate extraction deadline" after 110.9 ms real time |
| 200 × (1 MiB−1) dist-1 entries (ratio-exempt, 1.35 MB zip, 155:1 overall) | 209,715,000 B read and CRC-checked in 6,507 ms. A 201st entry is rejected at inspection |
| Two-entry 48 MB header flood | 174,821 ms, 0 output, largest event-loop gap 49.9 ms (DZ-01, DZ-03) |
| A single dist-1 200 MiB entry | rejected at inspection: ratio 158.8:1 is above 100:1 |

## 4. Corpus composition (per seed; seed 20261205 shown, seed 7777 equivalent)

The reference is `zlib.decompressobj(-15)`. A stream counts as accepted only if it reaches EOF, raises no error and leaves no unused whole bytes. Node `inflateRawSync` was also run as a second reference on every reference-accepted case and disagreed 0 times.

- Valid streams were run with the exact declared size, and also with sizes off by −1, +1 and +65,536 (all rejected).
- For invalid streams the harness also ran with an unbounded declared size, and searched for the exact decoded size whenever the stream decoded fully. This catches any accept-where-reference-rejects case.
- Every yielded chunk was checked: no larger than 65,536, not a view into a larger buffer, and never reusing a buffer. The consumer overwrote each chunk after delivery.
- Every fifth case (every third for seed 2) also ran in cooperative mode.

| Category | Cases | Reference accept / reject | Bounded decoder |
|---|---|---|---|
| A: zlib, levels 0–9 × DEFAULT/FILTERED/HUFFMAN_ONLY/RLE/FIXED, windows 9–15, memLevel 1–9, sync/full/partial/Z_BLOCK flushes, 7 data shapes × 16 sizes (0…200,000, including the 32 K and 64 K edges) | 4,836 | 4,836 / 0 | 4,836 identical |
| B: crafted multi-block streams (stored + fixed + dynamic + deep 15-bit + single-code trees, history across blocks and 64 KiB chunks) | 1,500 | 1,500 / 0 | 1,500 identical |
| C: 34 crafted edge/invalid families × 60 | 2,040 | 541 / 1,499 | All matched the reference except the two HDIST families (120 accepted, DZ-02) |
| D: random dynamic headers + random bits | 2,000 | 0 / 2,000 | all rejected |
| E: 1–4 bit flips / byte mutations of valid streams | 6,000 | 2,641 / 3,359 | identical / rejected, 0 divergences |
| F: truncations | 2,500 | 0 / 2,500 | all rejected |
| G: trailing data appended | 400 | 0 / 400 | all rejected |
| **Total (2 seeds)** | **38,529** | 19,060 / 19,469 | 19,060 identical; 240 divergences (DZ-02 only) |

The C families are: oversubscribed and incomplete literal and distance trees; single-code distance tree, both using the code and using the missing codeword; single-code literal tree; empty distance tree, used and unused; code-length tree oversubscribed, incomplete or single-code; repeat 16 first; 16/17/18 overrun; repeat across the literal/distance boundary; HLIT 287/288; HDIST 31/32; distance symbols 30/31 used; literal/length 286/287 used (dynamic and fixed); fixed distance 30/31; distance beyond output; distance exactly 32,768; length symbol 284 with extra 31; missing end-of-block code; stored NLEN mismatch; reserved BTYPE 3; non-final block then EOF; empty stored and fixed floods; overlapping-copy chains.

## 5. Coverage table

| Item | Result |
|---|---|
| **D1** stored blocks (LEN/NLEN) | Pass. 60/60 NLEN-mismatch cases rejected per seed. Level-0 and Z_FULL_FLUSH streams identical. 48 MiB stored payload identical |
| Fixed Huffman | Pass. Z_FIXED streams and crafted fixed blocks identical |
| Dynamic Huffman | Pass. A/B categories identical (6,336 per seed) |
| Canonical code construction | Pass. Deep 15-bit trees and random Huffman trees identical. Independent puff decoder agrees |
| Oversubscribed / incomplete trees | Pass. 60/60 rejected per family (literal, distance, code-length) |
| Single-code distance-tree special case | Pass. Used: 60/60 identical. Missing codeword: 60/60 rejected. Single-code literal tree: 60/60 identical |
| Invalid code lengths | Pass. Code-length tree oversubscribed or incomplete: 60/59 rejected, matching the reference. Lengths above 15 cannot be encoded |
| Repeat codes 16/17/18 overrunning | Pass. All reference-rejects rejected. 16 as first symbol: 60/60 rejected. Boundary-spanning repeat accepted correctly |
| Reserved literal/length 286/287 | Pass. Dynamic and fixed, 60/60 each rejected. HLIT 287/288: 60/60 rejected |
| Reserved distance 30/31 | Pass for use (60/60 dynamic, 60/60 fixed). **DZ-02** for HDIST 31/32 declaration |
| Invalid distances (beyond output / beyond 32 KiB) | Pass. All 51 beyond-output cases rejected. Distance 32,768 (the maximum encodable; beyond 32 KiB cannot be encoded) identical 60/60 |
| Lengths | Pass. Symbol 284 + extra 31 = 258 identical 60/60. Random lengths 3–258 identical |
| Overlapping copies | Pass. 60/60 overlap chains identical. Dist 1/7 floods correct (200 MiB) |
| History wraparound across output chunks | Pass. Periodic 32,767/32,768/32,769 and long-repeat sources up to 200,000 B identical. Ring-overlap `set` path exercised |
| Truncated streams | Pass. 2,500/2,500 rejected per seed. Non-final-then-EOF 60/60 rejected |
| Trailing data after final block | Pass. 400/400 rejected per seed |
| Expansion beyond declared size | Pass. Declared size −1, +1 and +65,536 never accepted (28,611 runs per seed). ZIP 5 MiB bomb declared 1,000 rejected |
| Output buffer ownership / reuse | Pass. 0 violations over 38,529 cases. The consumer overwrote every chunk |
| Allocation limits | Pass with note. Fixed 32 KiB history and 64 KiB output. Per dynamic block up to 2 × 64 KiB of tables (DZ-01 churn). The whole compressed entry (up to 50 MiB) is copied into memory (`zip-container.mjs:92`), by design |
| Empty-block floods and cooperative fairness | Pass. 1 M fixed / stored blocks in 59 / 72 ms. Block limit enforced at 1,000,001. Null yield every 64 blocks. Event-loop gap 1.8 ms |
| Cancellation / deadline | Pass. Cancel latency 0.15–0.64 ms. Deadline TIMEOUT confirmed. **DZ-03** (per-entry scope) |
| CPU exhaustion | **DZ-01** |
| Failure propagation | Pass for the decoder and candidate route (only `DataError` across 38,529 + 20,000 cases). **DZ-05** for the native route |
| CRC-32 integration | Pass. Consistent wrong CRC (stored and deflated) rejected after read. CRC of a damaged stream rejected. Consumer mutation does not affect the CRC. **DZ-09** note |
| **D2** local vs central (names, sizes, CRC, method, flags) | Pass. 9/9 mismatch cases rejected |
| Entry counts | Pass. EOCD more or fewer than central entries, disk/total mismatch, 0, 0xFFFF, and 10,001 rejected. 10,000 accepted and read |
| Aggregate expanded size and ratio accounting | Pass per handle. 3 × 70 MiB rejected. 1 MiB at 10,485 B (>100:1) rejected. 10,486 B accepted. Below-1 MiB entries exempt by policy. 201 exempt entries rejected. **DZ-04** across re-inspection |
| CRC validation | Pass (see above) |
| Path traversal, absolute, backslash, drive letters | Pass. 20 unsafe-path cases rejected (`..`, `/abs`, `//UNC`, `\`, `C:`, `C:x`, ADS, `%`, NUL, controls, empty and dot segments, >4,096 chars) |
| Filename canonicalization | Pass. Invalid, overlong and surrogate UTF-8 and high bytes without bit 11 rejected. **DZ-06** confusable characters accepted |
| Case / Unicode-normalization duplicates | Pass. Exact, case, NFC/NFD and Kelvin sign rejected. ß/SS and ı/I fail closed. Fullwidth (NFKC-only) coexist (DZ-06) |
| File/directory collisions | Pass. 5/5 rejected. Directory attribute without `/` rejected. Symlink and FIFO rejected |
| Hidden or overlapping data between entries | Pass for the data region (gap, two central records sharing one local header, size running into the next entry: all rejected). **DZ-06** for metadata channels |
| Entries overlapping the central directory | Pass. 3/3 rejected |
| Prepended / appended data | Pass. SFX prefix and bytes after the EOCD rejected |
| ZIP64 rejection | Pass. 6/6 rejected (extra 0x0001 central and local, 0xFFFFFFFF sizes and offset, ZIP64 EOCD + locator, zipfile `force_zip64`) |
| Encryption rejection | Pass. Bit 0, bit 6, bit 13, AES 0x9901 (+ method 99) rejected |
| Unsupported methods | Pass. Methods 1, 6, 9, 12, 14, 93, 95, 98 and 65535 rejected, as are bit 5 and stored with option bits |
| Data descriptors | Pass. With and without signature, stored and from zipfile streaming: accepted and correct. Missing, wrong CRC or size, 24-byte ZIP64, local non-zero mismatch, trailing bytes: rejected |
| Malformed extra fields | Pass. Truncated, size overrun (central and local), 0x7075 rejected. Valid unknown accepted |
| Multi-disk fields | Pass. 3/3 rejected |
| Comment length abuse | Pass. Too long, too short and central comment overrun rejected. 65,535 accepted. Self-consistent fake EOCD in the comment rejected |
| Concurrent extraction | Pass. A second read while one is active is rejected, without invalidating the archive. Two handles on the same Blob read concurrently (both routes) |
| Foreign or repeated entry handles | Pass. Repeated, other-archive, cloned entry and forged archive objects all rejected (both routes) |
| Archive invalidation after failure | Pass. Invalidated after CRC failure, consumer throw and abort (both routes) |
| Cancellation | Pass. Pre-aborted inspect and read give ABORTED. Mid-entry abort stops within one chunk (candidate 65,536 B, native 16,384 B) |
| Aggregate resource accounting | Pass per handle, ceilings clamp verified (7 loosened options give DATASET_LIMIT; a stricter caller limit is honoured; source >50 MiB rejected). **DZ-03 / DZ-04** across entries and passes |

**Not tested:**
- Real browser `DecompressionStream` and memory/PSS behaviour. Node's WHATWG streams were used for the native route.
- The full xlsx adapter end-to-end and the parent-transport idle kill. DZ-04 rests on code reading.
- A progress-emitting header flood that reaches 300 s (reasoned only, DZ-01).

## 6. Reproduction index (run from `/home/claude/reviews/deflate-zip`)

```
python3 -I scripts/gen_deflate_corpus.py corpus/deflate 20261205         # 19,276 cases
python3 -I scripts/gen_deflate_corpus.py corpus/deflate_seed2 7777       # 19,253 cases
node scripts/diff_deflate.mjs /home/claude/wt/rev-2de5c07 corpus/deflate/corpus.bin results/diff_deflate.json 5
node scripts/diff_deflate.mjs /home/claude/wt/rev-2de5c07 corpus/deflate_seed2/corpus.bin results/diff_deflate_seed2.json 3
python3 -I scripts/puff_permissive.py corpus/deflate/corpus.bin results/diff_deflate.json
python3 -I scripts/gen_adversarial.py corpus/adversarial
node --expose-gc scripts/perf_probe.mjs  /home/claude/wt/rev-2de5c07 corpus/adversarial results/perf_probe.json
node --expose-gc scripts/perf_probe2.mjs /home/claude/wt/rev-2de5c07 corpus/adversarial results/perf_probe2.json
python3 -I scripts/gen_zip_corpus.py corpus/zip                          # 147 archives
node scripts/zip_harness.mjs   /home/claude/wt/rev-2de5c07 corpus/zip results/zip_corpus.json
node scripts/zip_lifecycle.mjs /home/claude/wt/rev-2de5c07 results/zip_lifecycle.json
node scripts/zip_fuzz.mjs      /home/claude/wt/rev-2de5c07 corpus/zip corpus/zip_fuzz_accepted results/zip_fuzz.json 20000
python3 -I scripts/zip_fuzz_pycheck.py corpus/zip_fuzz_accepted results/zip_fuzz.json
node scripts/native_error_probe.mjs /home/claude/wt/rev-2de5c07 corpus/zip/ratio_1MiB_at_100.zip
```

Nothing was committed or pushed. The checkout under review was not modified.

---

## 7. 2026-12-06 remediation and current-head re-audit

This section supersedes stale dispositions in the historical report without rewriting its original evidence. Review target: remediation code commit `9b0707ebe320d0dbb546a7878c3da4870d9f1c06` following arrival head `c4e6b77576186f307f154827f1909e1b84489f2d`.

| ID | Current disposition | Evidence / remaining gate |
|---|---|---|
| DZ-01 | Optimization changed; evidence open | Fast Huffman root reduced 10 → 8. Focused DEFLATE/ZIP tests improved and pass 22/22, but the generated adversarial corpus and browser/PSS comparison are unavailable; do not call closed. |
| DZ-02 | Implemented; corpus rerun open | Native differential tests pass, but the two generated reference corpora are absent from this checkout. |
| DZ-03 | Tested | Workbook task checks use one absolute deadline across archive passes; XLSX regression passes. Browser parity remains. |
| DZ-04 | Tested | Expansion is charged cumulatively across workbook passes; XLSX regression passes. Browser parity remains. |
| DZ-05 | Tested in Node | Malformed native streams normalize to `INVALID_ZIP`; Chromium/WebKit native parity remains. |
| DZ-06 | Audited with residual | Controls/format characters and dangerous paths are rejected. Comments/extras are inert and never rendered or extracted. Trailing-dot/space and NFKC aliases are not collapsed because no filesystem extraction occurs and lookup is exact; any future filesystem/display use must reopen the threat model. |
| DZ-07 | Tested | Policy failures remain promise-only/asynchronous. |
| DZ-08 | Tested | Local and central versions must match; stored/simple requires at least 10; DEFLATE or data descriptor requires at least 20; versions above supported 20 reject. |
| DZ-09 | Tested | A real-stack late-CRC failure publishes zero datasets/cells; a valid retry then succeeds and deletion returns usage to zero. Browser e2e remains. |

Current native evidence: 22/22 focused DEFLATE/ZIP tests, 10/10 ingestion-stack tests, and 358/358 full PyPlot tests. Independent human acceptance, the generated corpus, and browser-native evidence remain external gates.
