# Phase 1.7 performance qualification

The pinned Playwright version runs Chromium and WebKit. The benchmark runs through a real worker on 10,000×10, 50,000×20, 100,000×20, 500,000×10 and 2,500×2,000 fixtures. A 25,000-row auxiliary dataset exercises both capped unique categories and repeated long labels. Each shape includes three rounds covering overview, direct summary, distribution, pair, frequency, duplicate and warm-cache requests. Pair eligibility has a minimum of 90% and both coefficients must be finite. Sample timings, medians and trial maxima are recorded. Elapsed times include message transfer. Serialization is measured separately.

| Gate | Threshold for each trial |
| --- | --- |
| Overview and pair | Below 15 seconds each |
| Summary, distribution, categories and duplicates | Below 5 seconds each |
| Warm cache, serialization, main-thread timer gap, cancellation | Below 1 second each |
| Serialized fixture payload | Below 256 KiB |
| Delete fixture datasets, then inspect registry | Zero logical cells, datasets, string/metadata units and tracked physical bytes |

Linux measures whole browser process-tree proportional set size (PSS) at 50 ms sampling, with before-seed, seeded, in-run peak, post-cancellation, deletion and worker-close samples. Browser allocators may retain address space or committed pages after releasing objects. The PSS figures are process measurements and may miss peaks between samples. Tracked registry bytes are independently measured, alongside upper bounds for profile typed workspace and cache. Local Windows runs can report timings and registry accounting. Linux artifact values are attached to final exact-candidate evidence in the PR.

The existing Explorer, validation, Dataset Manager, parser, registration and other browser performance workflows still run.
