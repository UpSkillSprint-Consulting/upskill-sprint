# Phase 1.10 test strategy

Run `node --test --test-concurrency=2 tests/pyplot-*.test.js`, `node scripts/pyplot-browser-smoke.mjs`, and `node scripts/benchmark-pyplot-analysis-data.mjs`. The browser fixture uses actual Chromium and WebKit and the actual worker, with a controlled role provider. Required hosted full regression compares the frozen branch to current main with predecessor policies and thresholds in place.
