# Saving and reopening a PyPlot workspace

PyPlot opens with a session-only workspace. Use **New workspace** to start another session. To keep data in this browser, open **Workspaces**, check the browser-local consent box, and choose **Enable local saving**. Name the workspace and choose **Save**. Turn on **Autosave** after the first successful save if you want later changes saved automatically.

The saved workspace list contains workspaces associated with your account in this browser. Open a workspace to restore its data and settings. Use its history to recover a retained revision. If a different tab has already saved newer changes, reopen its latest revision or save your current changes as a separate copy.

Use **Export workspace** for a complete, configuration-only, or selected-data portable file. The file is unencrypted and can contain raw observations and settings. Share it only with authorized recipients. Portable import and cloud saving are disabled in the production workspace.

Use **Use session only** to withdraw browser-local write consent. During a save or restore, wait for the operation to finish or choose **Cancel operation** when available, then withdraw consent. Existing local copies remain in the browser. If storage is full, export a copy or delete an unneeded saved workspace before retrying. If a worker fails, reload, re-enable local saving, and open the last committed revision.

When changes are unsaved, PyPlot asks before replacing the workspace or signing out. Save before closing the tab or navigating away. Browsers can suppress the tab-close warning, for example on mobile or before you interact with the page. They may display their own generic warning. PyPlot does not start an asynchronous save during page shutdown.

Use a saved workspace's **Delete** action to remove its retained local revisions. Separately downloaded files remain available. Clearing site data or browser eviction can remove local saves. Account scoping protects ordinary app access in the browser, and people with effective control of that browser profile or origin can still access the stored files. Use a private browser profile and retain an authorized backup when needed.
