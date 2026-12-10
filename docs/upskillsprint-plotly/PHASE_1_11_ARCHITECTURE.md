# Workspace persistence architecture

The Dataset Manager captures configuration from Explorer, Variable Selector, and Analysis Data Provider. The authenticated workspace session sends the operation to the existing data worker. The worker snapshots immutable column stores, dataset revisions, stable identities, and validated configuration into a versioned archive. The local adapter publishes metadata, revision data, and its retry receipt in one IndexedDB transaction.

Restore validates the outer container, frames, registry graph, and configuration before replacing the live worker registry. Registry replacement recreates the provider services. The view adopts settings from the committed result and prepares analysis again against the restored pin.

Session workspaces use the existing volatile registry. IndexedDB offers an asynchronous, transactional browser store for local revisions. Portable download uses the same binary container. Isolated cloud qualification uses a separate adapter backed by PostgreSQL transactions and RLS. The production workspace UI currently has no cloud path.

The cloud retry boundary carries the transaction ID from initial digest calculation through upload and publication. A transport failure can leave a private stage suitable for the same-ID retry. The previous committed revision remains the readable head until authenticated commit succeeds.
