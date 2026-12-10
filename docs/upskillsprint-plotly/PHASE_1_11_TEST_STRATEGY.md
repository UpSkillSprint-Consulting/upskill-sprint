# Phase 1.11 test strategy

Run the native suite with `node --test tests/pyplot-*.test.js`. Workspace tests cover lossless reconstruction, configuration pins, multi-parent lineage, SHA-256 integrity checks, invalid graph rejection, cancellation, migration, and local and cloud adapters. The PostgreSQL suite provisions an isolated database with the actual migration and switches fixture user identities to exercise its role and row policies.

Run the Playwright smoke scenarios in Chromium and WebKit. These exercise the real data worker and IndexedDB, including ownership, quota, interruption, competing tabs, and persistence across reload. The separate cloud browser runner uses a loopback bridge and the isolated PostgreSQL database.

The browser regressions exercise real IndexedDB transaction abort after a partial chunk write, storage refusal, unsupported database version, and dedicated Worker failure and recovery. The worker fixture holds a real payload read during save or restore of 100,000 rows, then crashes or cancels the worker operation before commit. It verifies the last revision, verifies the active registry on successful cancellation, and restores a committed observation with a fresh worker. The cloud browser runner exercises unreadable Blob slices during hashing and upload, cancellation during a part read, disconnect before append, a lost append reply, and exact same-ID retry. Use the isolated hosted gateway replay to verify real JWT and browser-network behavior.

The save fixture records the DOM live-region messages through preparing, serializing, validating, writing, committing and completion. The 100,000-row worker fixture verifies the matching progress sequence with real IndexedDB and confirms that the terminal value follows the committed storage operation. A human screen-reader check still needs to record the spoken announcements.

Run the persistence benchmark against both browsers. Capture every trial, save and restore timings, event-loop responsiveness, cancellation, cleanup, and Linux browser memory. Keep the exact candidate, artifact digests, and synthetic merge result together.
