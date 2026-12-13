# Phase 2A.13 shared operation management

Starting revision [`d5a72d1`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/d5a72d19691a9f3ee9f1e0a6caa0f019b70630c1). [Roadmap](ROADMAP.md#implementation-packages-and-dependencies) · [Workspace inventory](WORKSPACE_INVENTORY.json)

The [operation manager](../../pyplot/core/workspace-operation-manager.mjs) owns the existing serialized request lane for the dataset views, import wizard, workspace persistence and the connection check. Requests continue through the authorized binding and verified worker. The [workspace status controls](../../pyplot/core/workspace-operation-view.mjs) consume the manager's snapshots, and the upcoming shell can use the same contract.

| Contract | Behavior |
| --- | --- |
| `request(operation, args, options)` | Start work in arrival order after the previous transport settles. Preserve the owning view's resolved result, error and progress callbacks. |
| `getState()`, `onChange(state)` | Expose the queue count, active operation ID and type, cancellation availability, validated progress, activity phase and last outcome. Snapshots omit arguments, data and provider error messages. |
| `cancelActive(id)` | Cancel a cooperative active operation when its caller supplied a cancellation signal. An older ID cannot cancel a newer operation. A queued caller cancellation settles before transport dispatch. |
| `invalidate()` | Cancel queued work, request cooperative cancellation of active transport, clear public status, and discard late results after access loss, page exit or workspace replacement. Return a drain promise so the next request cannot race the previous transport. |

The worker's existing policy decides whether a cancellation succeeded or a write had already committed. The shared status displays a cancellation request while it waits for the worker. Confirmed writes still return success, and transport loss follows the existing workspace recovery flow. Provider operations outside the worker retain their existing cancellation controls.

The [focused tests](../../tests/pyplot-workspace-operation-manager.test.js) cover serialization, validated progress and stale callbacks, both cancellation paths, ID ownership, lifecycle invalidation, late commit acknowledgment, recovery status and the shared control. The next package is **2A.04**, which can use the command registry and operation status in the shell. Production activation remains outside this package.
