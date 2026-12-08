# Phase 1.10 worker and resource contract

The provider keeps at most three handles, 24 MiB of retained buffers and summary data, and a 15-minute handle lifetime. It checks exact workload estimates before allocating. A page is limited to 80 rows, 2,048 cells and 256 KiB. Shared eligibility and memberships are accounted once. Handles remain in the verified worker. Deletion invalidates them, and closing the worker discards all protected data and pending work.

Large text values are referenced in an exact page instead of truncated. Read them through the same live handle via `text`, supplying output ID, zero-based prepared row offset, selected column ID, and an optional UTF-16 `offset` and `limit` (up to 4,096 units). Follow `nextOffset` and concatenate chunks to recover the full value exactly.
