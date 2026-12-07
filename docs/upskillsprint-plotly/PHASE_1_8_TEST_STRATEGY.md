# Transformation test strategy

- Native worker contract checks pinning, confirmation, unsupported syntax, cancellation, retries, source preservation, profile integration, resource errors and lineage.
- The independent reference fixtures compare actual worker previews, commits, registered data and provenance against R 4.6.1 and separately verify suitable outputs with SQLite and analytic cases.
- The existing browser smoke invokes a dedicated transformation fixture with the actual authenticated binding and worker. Local and hosted engine versions and qualifications are recorded with the candidate.
- The Linux browser benchmark tests the five established shapes with separate success and correctly rejected rows. It reports tracked workspace resources and sampled process memory.
- The exact-head comparator separately executes main and candidate in the hosted workflow. Previously observed failure totals are historical. Use the exact comparison artifact for acceptance.
