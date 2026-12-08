# Selector performance qualification

## Local implementation checkpoint

The table records maxima from three trials per engine and shape on Windows with Node 24.22.3. Timings are milliseconds. The Windows run did not provide process PSS. The exact-head Linux artifact is the authoritative CI measurement.

| Engine | Rows × columns | Search | Eligibility | Preview | Cancel | Main-thread gap | Response bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| chromium | 10,000 × 10 | 0.3 | 30.3 | 0.8 | 6.0 | 11.1 | 9,537 |
| chromium | 50,000 × 20 | 0.3 | 92.6 | 0.7 | 10.6 | 11.1 | 9,539 |
| chromium | 100,000 × 20 | 0.2 | 178.2 | 0.8 | 8.5 | 11.2 | 9,539 |
| chromium | 500,000 × 10 | 0.3 | 160.0 | 0.8 | 8.4 | 11.2 | 9,537 |
| chromium | 2,500 × 2,000 | 0.7 | 13.8 | 1.0 | 1.6 | 11.4 | 18,881 |
| webkit | 10,000 × 10 | 16.0 | 77.0 | 15.0 | 0.0 | 23.0 | 9,537 |
| webkit | 50,000 × 20 | 15.0 | 218.0 | 15.0 | 7.0 | 25.0 | 9,539 |
| webkit | 100,000 × 20 | 16.0 | 499.0 | 15.0 | 3.0 | 24.0 | 9,539 |
| webkit | 500,000 × 10 | 15.0 | 617.0 | 15.0 | 4.0 | 16.0 | 9,537 |
| webkit | 2,500 × 2,000 | 15.0 | 31.0 | 16.0 | 0.0 | 17.0 | 18,881 |

Chromium and WebKit run 10,000×10, 50,000×20, 100,000×20, 500,000×10 and 2,500×2,000 using the existing workspace worker. Three trials cover metadata, roles and search, filtered and late-column discovery, pair preview, aligned eligibility, cache, serialization and restoration. The wide workload also verifies pre-allocation pair-limit rejection. Cancellation and deletion verify response latency and tracked cleanup. The smoke suite covers the real form rendering and assignment interaction.

Established gates are 15 seconds for bounded diagnostic work and 1.5 seconds for individual metadata and cache stages. Main-thread timer gap and cancellation each have a one-second threshold. Benchmark reply payloads stay below 256 KiB. Registry storage returns to zero after deletion. These leave room beneath the existing worker deadlines and keep interactive metadata fast. Linux process-tree PSS is sampled separately from logical registry and deduplicated storage accounting.
