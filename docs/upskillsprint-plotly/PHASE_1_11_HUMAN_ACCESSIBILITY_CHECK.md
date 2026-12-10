# Phase 1.11 human accessibility check

Use NVDA with Chromium on Windows, or record another supported screen reader and browser combination. Use the final PR #449 commit locally. The existing hosted preview may be from an earlier revision.

The consolidated operator package includes setup and return instructions and a machine-readable template for all 19 journeys. Record observed words, focus and keyboard behaviour on the tested system. The committed automated scanner and earlier direct contrast measurements are supporting evidence. Requirements 133 and 188 remain open until a human result is recorded.

## Setup

1. Open the repository at the candidate commit and use its existing Node and Playwright setup. For a fresh test checkout, run `npm ci`, `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.
2. Start the screen reader. In the repository root, run `node scripts/pyplot-fixtures/workspace-accessibility.mjs`. A separate Chromium window opens with generated datasets and a simulated Administrator. Record the commit, clean or dirty state, OS, browser and screen reader versions. The fixture serves only the local loopback address and starts no cloud or import service.
3. Use Tab, Shift+Tab, Enter, Space and Escape for the journeys below. Use screen-reader heading, region, and table navigation to check semantics. Record what is actually announced. Wording and announcement order vary by combination.

## Journeys

| Action | Expected outcome |
| --- | --- |
| Navigate to Dataset Manager and Workspace using headings and links. Inspect the default state. | Heading and regions are discoverable. The workspace starts in Session only mode. The save-consent checkbox starts unchecked. Unavailable Save and Enable local saving are exposed as disabled. |
| Tab to the consent checkbox and enable local saving. Activate **Save** with Enter. | The checkbox has a meaningful name and the local-storage explanation is available. The application announces that local saving is enabled and that the workspace was saved. Focus lands on the Workspace heading after enabling and returns to Save after saving. |
| Open **Actions for Untitled workspace**, then **Rename**. Try a spaces-only name. Enter a valid name and confirm. | The dialog has a name and description, and focus goes to Workspace name. The invalid name produces a focused field and actionable validation message. The valid rename is announced and the surviving action can regain focus. |
| Change the workspace name and save a second revision. Toggle autosave on, make another change and wait for a saved status, then toggle it off. | The checkbox state and status communicate both modes. A save status is announced without losing the current field focus. Explicitly saved revisions remain in history. |
| Open the row action **History**, then open an older saved revision. | Focus goes to the Saved revisions disclosure when it opens. Revision actions have names. On restore, the completion status is announced and focus goes to Workspace. |
| Enter **Export workspace**. Tab and Shift+Tab, then press Escape. Reopen and confirm a synthetic export. | The export dialog announces its title and privacy description. Keyboard focus stays inside it, Escape closes it and returns focus to Export workspace, and a successful export announces completion and restores focus. |
| Open the saved row action **Delete**. Cancel once, then confirm on this disposable fixture. | The destructive confirmation describes the scope and starts focused on Cancel. After cancel the action remains usable. After confirmation the removed row is no longer exposed, deletion is announced and focus has a meaningful location. |
| Choose **Use session only** and confirm. Then make an unsaved change and activate **Sign out of synthetic workspace**. Cancel once and confirm on a repeat. | The session-only mode and warning are read, focus returns to Workspace, and local Save is disabled. The unsaved-work warning can be cancelled. Confirming sign-out clears the authorized UI. |
| At a viewport around 320 CSS px and at 200% zoom, repeat the saved-table and modal checks. Repeat the caption check in light and dark mode. | Focus is visible and not covered. The page reflows without a horizontal page scrollbar. Any table overflow stays within its keyboard-scrollable region. **Local workspace copies** remains visible and names the table even when the table scrolls. Normal caption text has at least a 4.5:1 contrast ratio. |

For the authorized import path, use the synthetic offline portability verifier. With the screen reader, select an archive using the named file field, run verification from the keyboard and listen for the result. Use the current candidate's kit. The normal workspace keeps portable import disabled.

For conflict and fault scenarios, ask the engineer to reproduce the synthetic competing-write or storage failure from the workspace browser tests. Verify the status or error is announced, its instructions can be followed from the keyboard, and no error depends solely on color. If a case was not available to exercise with the screen reader, record it as untested.

## Record for PR #449

Report pass, fail or untested for each row. Include time, platform, browser, assistive technology and version, the candidate commit, observed announcements and focus, and reproduction steps for failures. Label the portable test result with its kit commit.

## Automated companion

With Playwright Chromium and WebKit installed, run `node scripts/pyplot-fixtures/workspace-accessibility.mjs --axe PATH_TO_AXE_MIN_JS`. Provide a locally installed axe-core browser bundle. The process exits nonzero on violations and emits the revision, engine versions, widths, themes, violations and manual-check targets. Keep this output separate from the human record.
