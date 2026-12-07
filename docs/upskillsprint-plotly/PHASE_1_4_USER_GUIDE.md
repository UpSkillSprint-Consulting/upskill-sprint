# Use the PyPlot data explorer

Open PyPlot as an authorized administrator. Select **Refresh datasets** to find datasets already registered in the current workspace, or **Open sample dataset** to register a small process-measurement example. File imports are disabled in this deployment.

- Scroll or use **Previous rows** and **Next rows**. Use the column buttons to move across wide datasets. The row number always identifies the original source position.
- Search all columns or select a column and apply a type-status filter or sort. Search is case-insensitive and recognizes the displayed ISO date and time. Ascending and descending sorts keep missing values last and preserve source order for tied values.
- Select a source row and column to edit. Choose a value kind and enter the new value, then select **Save cell revision**. For a long preview, use **Load full cell for editing**. The editor supports up to 32,767 characters. A decimal point is required for numeric input. Use ISO dates and times, and include a time zone offset for a datetime.
- **Save type declaration** changes the column’s interpretation without converting its values. Column profiles distinguish valid values, invalid values, missing values and blank text. Numeric and temporal extrema count only valid values.
- The workspace maintains earlier versions for pinned reads. Edits use the current version. Refresh if a version conflict is reported. Scrolling does not discard an active draft. Save or discard it before changing the dataset, column, or query.

Search, filtering and sorting are temporary display operations. Neither they nor the explorer export, persist, or upload your data. The workspace is cleared on session revocation or page close.
