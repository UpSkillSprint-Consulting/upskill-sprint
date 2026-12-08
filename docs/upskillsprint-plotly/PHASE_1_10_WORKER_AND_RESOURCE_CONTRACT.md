# Phase 1.10 worker and resource contract

The provider keeps at most three handles, 24 MiB of retained buffers and summary data, and a 15-minute handle lifetime. It checks exact workload estimates before allocating. A page is limited to 80 rows, 2,048 cells and 256 KiB. Shared eligibility and memberships are accounted once. Handles remain in the verified worker. Deletion invalidates them, and closing the worker discards all protected data and pending work.
