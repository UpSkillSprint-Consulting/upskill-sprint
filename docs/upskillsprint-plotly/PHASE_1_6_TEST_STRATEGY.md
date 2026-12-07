# Phase 1.6 testing

Baseline `727a7147` had 382 passing native PyPlot tests with no failures or skips. The previous full report supplied historical counts only. The required CI comparator revalidates against freshly fetched main.

Run `node --test tests/pyplot-*.test.js`, `node scripts/pyplot-browser-smoke.mjs`, `node scripts/pyplot-browser-import-e2e.mjs`, and `node scripts/benchmark-pyplot-management.mjs`. Native coverage includes active and historical pins, duplicate names, independent sparse edits, two-edge successor protection, dependency guards, limits, cancellation races, stale confirmations, retry identity, tracked storage and version-scoped validation. Chromium and WebKit use actual workers. Import tests run a test-only enabled fixture and separately verify the production disabled bootstrap.

The browser benchmark covers 10,000 × 10, 50,000 × 20, 100,000 × 20, 500,000 × 10 and 2,500 × 2,000. Each starts with a registered source and predecessor. It runs three duplicate/revision/history/dependency/deletion/replacement cycles, exercises selection and cancellation, renders the manager and explorer, and checks final cleanup in the live worker. Both logical and shared-storage counts are asserted. This covers repeated cycles under the existing ten-million-cell workspace quota.

Before hosted qualification, acceptance gates were set at 1 second for each management request, cancellation and sampled main-thread gap, 5 seconds for initial manager and grid display, and 256 KiB for serialized management replies on the qualification shapes. Commands should not scan observations. The budget allows runtime variation at the 2,000-column cap and leaves headroom under existing worker timeouts. Existing Phase 1.3, 1.4 and 1.5 gates remain in force.

Hosted Linux whole-browser process-tree PSS is sampled every 50 ms. The artifact records empty, seeded, peak and post-deletion measurements. Browser allocator behavior and sample granularity limit interpretation. Input cells, text and metadata are synthetic. Local Windows runs qualify the timings and registry accounting. Live assistive technology and live subscriber role verification require separate access and equipment.
