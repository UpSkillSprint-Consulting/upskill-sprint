# Validate data in PyPlot

Open a registered dataset in Data Explorer. **Infer types** reports evidence for the pinned version. For large columns it samples up to 512 evenly spaced rows. **Validate dataset** checks every cell against the current declarations and policies. Results count cells and show rows separately. Use **Show columns** to find missing, invalid, censored or unresolved values. **Cancel operation** interrupts active work.

Choose a column and **Inspect selected column**. Select a source row in the result table to open its grid location. Results refer to the version shown in the caption. The grid retains ordinary source order when it opens a source row from the inspection. Change a value explicitly using the cell editor, then validate the new version.

To change the declared type, choose the new type and select **Check proposed declaration**. Review the exact classifications and compatibility count. If needed, inspect invalid or unresolved observations under the proposal. **Save declaration and policy** creates a new version and preserves stored observations and earlier versions. This step changes metadata. It performs no cleanup or conversion.

- A manufacturing identifier such as `000123` can stay text. Use an identifier role when setting up the schema.
- A lab observation such as `≤0.01` means at or below 0.01. Set an explicit limit for a known `ND` threshold. With no limit, the observation remains unresolved.
- A finance value such as `1,234` needs an explicit locale. For a regional date such as `01/02/2026`, choose day/month/year or month/day/year.
- A marketing satisfaction scale can use exact, ordered categories. Enter the labels as a JSON array in their intended order, then choose Ordinal.
- In synthetic clinical data, a missing reading is distinct from a bounded measurement. Configure missing indicators explicitly and keep legitimate labels such as `NA` if they describe a region.

Use **Selected column policy** to configure indicators, locale, dates, category levels, censoring and Boolean tokens. **Reset policy controls** restores inherited dataset settings or built-in defaults for the draft. Review and save to apply the draft. When validating an enabled fixture import, choose mixed storage to retain numeric text and censor bounds, then check a numeric declaration after registration. Production source imports are disabled. A stored null cannot identify a source token the parser no longer retains.
