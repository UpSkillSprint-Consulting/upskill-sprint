# Physical-device portability check

This qualification uses only synthetic observations. The offline verifier runs the workspace restore and export code from the recorded revision. Transfers use local files. The verifier needs neither a PyPlot login nor a Supabase project. The production preview keeps portable import disabled.

## Prepare the kit

The consolidated Phase 1.11 operator package includes a Windows launcher, a checksum manifest and a return checklist for the four JSON reports. Use the package linked in the PR closure handoff and record its candidate SHA. Verify its manifest before opening the standalone verifier.

An engineer with the clean candidate checkout and its installed development dependencies runs:

```sh
node scripts/build-pyplot-portability-kit.mjs ../pyplot-portability-kit
```

Use an empty destination. The generator verifies all fixtures before writing the standalone HTML, six archives, and the expected-results manifest. Its revision and checkout state appear on the verifier and in downloaded results. A changed checkout is suitable for rehearsal. Use the clean final PR revision for acceptance or record why evidence from another revision applies.

## Run the check

1. On **physical device A**, open `verify-portability.html` in a current browser. Enter the device model, OS, and browser version. Select **All six supplied archives** and choose `current.ppw`, `legacy.ppw`, `selected.ppw`, `configuration.ppw`, `corrupt.ppw`, and `truncated.ppw` together. Select **Verify archives**.
2. Confirm that the first four archives restore and re-export. The two negative archives should be rejected with the active workspace intact. Download the JSON result and the re-exported workspace. Label them as the device A full-suite result and the device A export.
3. Transfer the kit and device A's re-exported workspace to **physical device B**. Open its local verifier. Run the six-file check as on device A and save the JSON result separately. Then choose **Archive re-exported by the other device** and select the file re-exported by device A. Verify it, save the device B import result, and download the new device B re-export.
4. Transfer the device B re-export back to device A. Select **Archive re-exported by the other device**, verify the device B file, and save the device A import result.
5. Attach the four JSON results to PR #449 or give them to the engineering reviewer. Include the tested PR revision and indicate which machines are physically separate. No side-by-side manual cell comparison is needed. Record any failure rather than replacing its result with a retry outcome.

The browser must allow local files to use Web Crypto. If it blocks that, use Chrome on the same physical computer or serve the unmodified kit through a loopback-only static server on that computer. Files stay local. The verifier has no network access and fails if it attempts to initialize persistent workspace storage.

## Evidence in a passing result

- Complete and selected exports preserve dataset and row identities, declared types, dates, Boolean values, categorical labels, missing values, numeric edges, signed zero, and historical and edited observations.
- The selected archive includes the joined dataset and its two parent datasets and omits an explicitly unrelated dataset. The verifier compares the joined observation's lineage to both parents.
- Explorer filter and sort results, the Selector roles and their historical pin, and the Analysis Data Provider configuration and output rows match the manifest.
- Version 1 migrates to the current fingerprint and the source bytes are unchanged. Configuration-only import requires the matching graph and preserves it. Corrupted and truncated archives preserve the active graph.
- Each unchanged initial file matches its expected SHA-256. Round-trip reports identify the actual file SHA-256 and verify the normalized workspace fingerprint.

Requirement 107 remains open until two physical devices supply the corresponding results or the owner records an authorized disposition. A rehearsal on one physical device, even with independent browser profiles or engines, only qualifies that part of the test.
