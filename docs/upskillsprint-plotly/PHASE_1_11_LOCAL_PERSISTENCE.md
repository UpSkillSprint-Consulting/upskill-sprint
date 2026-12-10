# Local persistence

IndexedDB stores workspace metadata, revisions, binary chunks, retry receipts, and one optional pending cloud publication per account. Browser storage limits and recovery behavior are documented together with the real Chromium and WebKit test paths.

[Local storage implementation](PHASE_1_11_LOCAL_STORAGE.md)

## Native browser storage mode qualification

The local adapter from `d56092b980d899f6e3de5d273ba3849b868c51a7` passed on Chromium 151.0.7922.34 and WebKit 26.5 using native IndexedDB, a loopback origin, and a synthetic owner and payload.

| Behavior | Chromium | WebKit |
| --- | --- | --- |
| Save before explicit consent returns `LOCAL_WORKSPACE_CONSENT_REQUIRED` | Passed | Passed |
| Normal profile restores the saved payload after browser restart | Passed | Passed |
| An ephemeral browser context restores the saved payload in a second page of the same context | Passed | Passed |
| A simultaneous ephemeral context starts empty at the same origin | Passed | Passed |
| A new ephemeral context starts empty after closing the context that saved | Passed | Passed |
| Storage Manager exposes quota and usage in the browser harness | Reported in both modes | Unavailable in both modes |

The fixture used Chromium and WebKit browser-native ephemeral contexts. IndexedDB was available in both. A restrictive Chromium profile with cookies and site data blocked did deny IndexedDB open and exposed a failure in the baseline adapter. The remediated adapter reported `WORKSPACE_STORAGE_UNAVAILABLE` and offered the session workspace and export recovery options. The local browser fixture also passed in both engines and distinguishes an open failure from an interruption of an active transaction. An earlier fixture explicitly deleted its synthetic database to exercise storage-loss recovery. Browser-managed eviction remains unobserved.
