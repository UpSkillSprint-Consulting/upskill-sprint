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
