# DOE04 first screening slice

The Plackett–Burman entry generates a 12-run base plan with up to 11 two-level factors and uses the published 12-run cyclic construction. Standard order and within-block randomization are reproducible in PyPlot. An optional full foldover adds the sign-reversed runs before the worksheet is created. The preview compares main-effect to two-factor-interaction correlations with and without those runs.

Analyze a released screening worksheet using the factorial Results editor. The default is main effects. Results reports nonzero correlations between fitted terms and candidate main effects or two-factor interactions in the eligible rows. Missing runs can change the correlations. The worker verifies plan identity and retains standard and randomized order through native save/reopen. Saturated and aliased fits use the same inference guardrails as DOE03.

Tests qualify the 12-run first-column convention, eleven balanced and orthogonal main effect columns, absolute one-third partial aliases for disjoint main and interaction columns, zero main-to-interaction alias after a full foldover, seeded schedules, and exact model and worksheet replay. The planned foldover creates a new schedule. Augmenting a worksheet that already contains completed runs, definitive screening, the Quick Design comparison, and power remain subsequent DOE04 work.

[Minitab Plackett–Burman design table](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/supporting-topics/factorial-and-screening-designs/plackett-burman-designs/)
