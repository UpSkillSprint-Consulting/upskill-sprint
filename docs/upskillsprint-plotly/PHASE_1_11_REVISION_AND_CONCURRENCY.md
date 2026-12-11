# Revisions and concurrency

Every committed local save has a revision ID and a parent reference. Expected revision checks occur inside the IndexedDB write transaction. Each retry receipt ties a request ID to a particular owner and request payload. A conflicting write leaves both the newer saved revision and the conflicting tab's working data available. The library exposes the latest revision, separate copy, and prior revision actions.

The local adapter retains up to five revisions per workspace. Rollover and deletion clean up their browser storage records. A stale explicit ID cannot recreate a removed workspace. Cloud commits use a separate server-side ownership and expected-revision check.
