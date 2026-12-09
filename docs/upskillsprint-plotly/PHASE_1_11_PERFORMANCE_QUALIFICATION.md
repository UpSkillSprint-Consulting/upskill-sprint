# Workspace persistence performance qualification

The browser benchmark uses the actual worker and IndexedDB with 10,000 × 10, 50,000 × 20, 100,000 × 20, 500,000 × 10 and 2,500 × 2,000 synthetic datasets. Save and restore are measured against limits of 1, 3, 5, 10 and 10 seconds respectively. Each observation includes identity, dimensions, and a last-column value check.

Accepted timings must come from the exact pull request candidate. The browser workflow attaches the report with per-engine trials, responsiveness and cancellation observations, and Linux PSS samples when available. An isolated cloud functional run records a separate report. Hosted-network capacity or latency cannot be inferred from the loopback report.
