# Phase 2A.03 command and capability routing

Starting revision [`a7bde79`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/a7bde7979cd23f6c841cde607164d185eac477b7). [Workspace inventory](WORKSPACE_INVENTORY.json) · [Roadmap](ROADMAP.md#implementation-packages-and-dependencies)

The [application registry](../../pyplot/core/application-commands.mjs) defines stable command IDs, labels, categories, optional icon IDs, destinations and scoped shortcuts. `capability(id)` returns availability with a reason. Current commands open workspace views. The proposed plot designer and Assistant report explicit unavailable reasons and have no enabled controls. The shell can consume the registry when it introduces the menu and toolbar.

| Existing workspace destination | Command ID | Shortcut inside workspace navigation |
| --- | --- | --- |
| Workspaces | `file.workspaces` | W |
| Datasets | `data.datasets` | D |
| Import wizard | `file.import` | I |
| Data explorer | `view.explorer` | E |
| Data validation | `data.validate` | V |
| Statistical profile | `stat.profile` | P |
| Transform data | `data.transform` | T |
| Select variables | `data.select-variables` | R |
| Prepare analysis data | `data.prepare-analysis` | A |
| Theme gallery | `view.theme-gallery` | G |

Links keep their fragment targets and native Tab and Enter behavior. Ordinary activation of workspace links and the scoped shortcuts uses one dispatch path. An authorized command focuses its destination and adds the fragment to browser history. Shortcuts require focus on a workspace navigation link. Modified, composed, repeated and out-of-navigation keystrokes retain native behavior. Existing direct bookmarks and browser history continue to work under the workspace access gate.

The command dispatcher shares the [workspace binding](../../pyplot/core/workspace-binding.mjs)'s server-backed administrator check. An account change, revocation, stale response or page disposal prevents a late command from opening its view. Rapid navigation applies the latest request. Command checks perform no dataset operations. Existing data, import, persistence and publisher restrictions continue through the session and worker boundaries.

[Focused tests](../../tests/pyplot-application-commands.test.js) verify capability reasons, link and keyboard dispatch, focus and fragment behavior, native key handling, account changes, role denial and concurrent activation. The next dependency package is **2A.13, shared operation management and cancellation**, before the 2A.04 shell.
