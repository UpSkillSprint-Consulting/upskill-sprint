# Phase 1.11 test strategy

Run the native suite with `node --test tests/pyplot-*.test.js`. Workspace tests cover lossless reconstruction, configuration pins, multi-parent lineage, SHA-256 integrity checks, invalid graph rejection, cancellation, migration, and local and cloud adapters. The PostgreSQL suite provisions an isolated database with the actual migration and switches fixture user identities to exercise its role and row policies.

Run the Playwright smoke scenarios in Chromium and WebKit. These exercise the real data worker and IndexedDB, including ownership, quota, interruption, competing tabs, and persistence across reload. The separate cloud browser runner uses a loopback bridge and the isolated PostgreSQL database.

Run the persistence benchmark against both browsers. Capture every trial, save and restore timings, event-loop responsiveness, cancellation, cleanup, and Linux browser memory. Keep the exact candidate, artifact digests, and synthetic merge result together.
