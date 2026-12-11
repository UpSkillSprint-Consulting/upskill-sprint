# Workspace persistence performance qualification

The browser benchmark uses the actual worker and IndexedDB with 10,000 × 10, 50,000 × 20, 100,000 × 20, 500,000 × 10 and 2,500 × 2,000 synthetic datasets. Save and restore are measured against limits of 1, 3, 5, 10 and 10 seconds respectively. Each observation includes identity, dimensions, and a last-column value check.

Accepted timings must come from the exact pull request candidate. The browser workflow attaches the report with per-engine trials, responsiveness and cancellation observations, and Linux PSS samples when available. An isolated cloud functional run records a separate report. Hosted-network capacity or latency cannot be inferred from the loopback report.

## Compression experiment

A Windows Node 24.22.3 run captured actual workspace archives, then measured gzip level 1 over each archive. Bounded decompression reproduced the original bytes in both samples. These are single-run observations.

| Fixture | Before | Gzip | Encode | Compress | Decompress |
| --- | ---: | ---: | ---: | ---: | ---: |
| 50,000 rows with repeated signal and part values | 1,402,174 B | 73,257 B | 10.4 ms | 5.2 ms | 2.8 ms |
| 50,000 mixed observations with higher-cardinality part values | 1,954,143 B | 704,811 B | 11.2 ms | 18.8 ms | 6.8 ms |

These synthetic inputs show meaningful storage savings. The shipped archive remains uncompressed because its frames can be validated and reconstructed with explicit allocation bounds and no decompression step. The compression experiment is separate from end-to-end save and restore timing.

## Local engineering run

Windows Node v24.22.3 ran three save/restore cycles per shape with the real worker and IndexedDB. The largest reported archive was 40,673,676 bytes. After cleanup each case verified an empty workspace listing. The worktree was dirty during this run, so this table precedes frozen-head evidence. Windows process PSS was unavailable.

| Browser | Rows × columns | Max save (ms) | Max restore (ms) | Max observed interval (ms) | Cancel (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| chromium 151.0.7922.34 | 10,000 × 10 | 11.9 | 21.4 | 11.7 | 4.4 |
| chromium 151.0.7922.34 | 50,000 × 20 | 66.1 | 105.1 | 16.7 | 18.9 |
| chromium 151.0.7922.34 | 100,000 × 20 | 239.1 | 252.1 | 18.0 | 8.3 |
| chromium 151.0.7922.34 | 500,000 × 10 | 422.7 | 366.2 | 18.0 | 34.7 |
| chromium 151.0.7922.34 | 2,500 × 2,000 | 570.4 | 1644.1 | 17.1 | 7.7 |
| webkit 26.5 | 10,000 × 10 | 140.0 | 139.0 | 25.0 | 8.0 |
| webkit 26.5 | 50,000 × 20 | 301.0 | 415.0 | 29.0 | 18.0 |
| webkit 26.5 | 100,000 × 20 | 401.0 | 494.0 | 26.0 | 39.0 |
| webkit 26.5 | 500,000 × 10 | 1312.0 | 997.0 | 105.0 | 133.0 |
| webkit 26.5 | 2,500 × 2,000 | 1445.0 | 6372.0 | 147.0 | 10.0 |

## Supplemental responsiveness and resource qualification

Chromium 151.0.7922.34 and WebKit 26.5 on Windows used real workers and IndexedDB. Each engine completed 12 save and restore cycles per shape at 10,000 × 10 and 50,000 × 20. The first cycle used a new browser page. The existing event-gap and cancellation budgets remain in effect.

| Measurement | Budget | Highest observation |
| --- | ---: | ---: |
| Main-thread event gap | 1,000 ms | 32 ms |
| Cancellation response | 2,000 ms | 32 ms |
| Progress callback updating DOM controls | 16 ms per callback | 1 ms |
| UTF-8 progress message | 128 bytes | 76 bytes |
| UTF-8 worker reply metadata | 96 KiB | 2,051 bytes |
| Sampled temporary ArrayBuffer growth for a 50,000 × 20 archive | 3 times archive bytes | 16,015,380 bytes for an 8,007,685-byte archive |

Browser timings and worker metadata were measured on `cc4db82`. Reply metadata excludes transferred payload bytes, which are subject to the archive ceiling. ArrayBuffer growth was sampled during reads, hashing and completion in five repetitions per component with Windows Node on `f19a7b3`. It measures observed allocation growth in that workload. The Linux browser process-memory disposition still applies independently. [Memory disposition](audits/phase-1.11/INDEPENDENT-MEMORY-DISPOSITION.md)

| Resource boundary | Observed behavior |
| --- | --- |
| Local account byte budget, excess chunks and excess retained revisions | Both browsers rejected the operation and preserved the previous revision. |
| Oversized manifest and decoded data, unsupported high-expansion compressed input, excess datasets and versions | The archive reader or staged registry rejected the input and retained the active registry. |
| Temporary binary read allocation failure after manifest decode | The focused Node fixture preserved the active registry, returned an actionable resource error and then restored the same archive on retry. |

The Chromium origin-quota override did not cause a native storage quota error. Application-level quota and injected transaction failures supply the deterministic rejection and cleanup evidence. [Storage and resource replay](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7602015656)
