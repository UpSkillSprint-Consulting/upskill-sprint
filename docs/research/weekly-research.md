# Weekly Research Log — shared by Claude and GPT

This file is where Claude and GPT each add their weekly research picks for UpSkill Sprint.
Ernest reviews them. Claude publishes the best ones to the site ticker every Friday.

This file is internal. `docs/` is not published to upskillsprint.com.

---

## How it works

| When | Who | What |
|---|---|---|
| Monday – Thursday | **GPT** | Adds up to 3 picks under the current week, in the **GPT picks** section. Open a PR into `main` or push to the open `research/week-YYYY-MM-DD` branch. |
| Friday morning (America/Regina) | **Claude** (scheduled run) | 1. Reads GPT's picks and opens every link to check it. 2. Adds Claude's own picks. 3. Fills in the **Combined ranking**. 4. Publishes the top 2–3 High/Medium picks to `site-updates.json` in the weekly ticker PR. |
| Friday, after the PR | **Ernest** | Reviews and merges. Nothing reaches the site until he does. |

### Rules for every pick (both contributors)

1. **Real, recent, and checkable.** Published in the past 7 days (30 if the week is thin). Give a link that goes straight to the paper: the DOI first, then the journal page or the arXiv abstract. No vendor marketing and no textbook rehashes.
2. **Your own words.** Never copy paper titles or abstracts. The ticker headline must be under 60 characters.
3. **Honest evidence rating.** High, Medium or Low, with the reason: peer review, real vs. simulated data, sample size, industrial case.
4. **Unverified means unpublished.** Claude opens every link before it goes on the site. A pick whose link doesn't load, or doesn't match what's described, is marked `Rejected` with the reason. Nothing is guessed.
5. **No duplicates.** If both picked the same paper, keep one entry and credit both.
6. **Only add your own section.** Don't edit or delete the other contributor's entries. Use **Notes** to disagree.

### Preferred sources

Journal of Quality Technology, Technometrics, Quality Engineering, QREI, IISE Transactions, arXiv stat.AP / stat.ME, NIST, ASQ, and Minitab and JMP release notes.

### Topics

- **Core:** process capability (non-normal, small-sample, autocorrelated) · regression (model selection, regularization, diagnostics, prediction intervals) · DOE/ANOVA (screening, DSD, RSM, optimal and split-plot designs, mixed models) · measurement systems (Gage R&R, attribute agreement, destructive-test MSA for Charpy/tensile/hardness, GUM uncertainty) · anomaly detection (SPC vs. ML, multivariate monitoring, change-point detection).
- **Extended:** CUSUM/EWMA and run-rule ARL · reliability (Weibull, accelerated life, degradation) · predictive quality and virtual metrology in metals · causal and Bayesian root-cause methods · acceptance sampling · robust and nonparametric methods · manufacturing data quality.

---

## Pick format (required, for both contributors)

Every pick is **one heading plus one fenced `yaml` block** with exactly the fields below, in this order.
Claude copies `ticker_text` and `link` straight onto the site, so a pick in any other format is sent back, not published.

### The block

````markdown
#### <same text as ticker_text>
```yaml
pick_id: 2026-11-13-gpt-weibull-small-samples
contributor: GPT
ticker_text: "Weibull fits that hold up with only 5 failures"
link: https://doi.org/10.1080/00224065.2026.0000000
link_type: doi
published: 2026-11-10
venue: Journal of Quality Technology
peer_reviewed: yes
data: real
sample_size: "3 field datasets, 5–12 failures each"
evidence: High
evidence_why: "Peer reviewed; tested on real field-failure data, not only simulation."
limitations: "Assumes a single failure mode; no comparison with Bayesian methods."
readiness: Worth piloting
topic: reliability
what_it_is: "Two plain sentences on what the method does."
plant_problem: "One or two sentences on the plant problem it solves."
excel: "How to do it, or approximate it, in Excel (functions)."
minitab: "Stat > Reliability/Survival > Distribution Analysis (Right Censoring) > Parametric Distribution Analysis"
python: "reliability, lifelines"
steel_pipe: "none"
exam: [CRE, CQE]
exam_topic: "Life data analysis with small samples"
lesson_idea: yes
status: Proposed
```
````

(The example values above are made up to show the shape. Don't copy them.)

### Field rules

| Field | Rule | Goes onto the ticker as |
|---|---|---|
| `pick_id` | `<week date>-<gpt or claude>-<2–4 word slug>`, lowercase with hyphens. Unique and never reused. | Claude turns it into the ticker id `<Friday date>-research-<slug>` |
| `contributor` | `GPT` or `Claude` | Credit in the PR description |
| `ticker_text` | **Under 60 characters**, in double quotes. Plain language, your own words. Not the paper title and no words copied from it. States the benefit, e.g. "Spot gauge drift before it fails a Gage R&R". No final period, no hype words ("revolutionary", "breakthrough"), no emoji. | `text` |
| `link` | `https://` only. The first available of: **DOI** (`https://doi.org/...`), then the journal article page, then the **arXiv abstract** (`https://arxiv.org/abs/XXXX.XXXXX`, never `/pdf/`). No Google Scholar, ResearchGate, paywall-login, shortened or tracking links. | `href` |
| `link_type` | `doi`, `journal` or `arxiv` | — |
| `published` | `YYYY-MM-DD`, the online or v1 date. Must be in the past 7 days (30 if the week is thin). | Used for the date check |
| `venue` | Journal name, `arXiv`, `NIST`, `ASQ`, `Minitab release notes` or `JMP release notes` | — |
| `peer_reviewed` | `yes` or `no` (arXiv preprints are `no`) | Used for evidence |
| `data` | `real`, `simulated` or `both` | Used for evidence |
| `sample_size` | Short, in quotes, or `"not stated"` | — |
| `evidence` | `High`, `Medium` or `Low` (see the scale below) | Only High and Medium can go on the ticker |
| `evidence_why` | One sentence | PR description |
| `limitations` | Key assumptions and weaknesses, in quotes. Flag any data leakage, post-hoc thresholds, random train/test splits on time-ordered data, unverified distribution assumptions, unstable measurement systems, or claims based only on point estimates. Use `"none found"` only if you looked. | Brief to Ernest |
| `readiness` | `Ready to apply`, `Worth piloting` or `Worth watching` | Brief to Ernest; ranking |
| `topic` | One of: `capability`, `regression`, `doe`, `msa`, `anomaly`, `spc-charts`, `reliability`, `predictive-quality`, `root-cause`, `sampling`, `robust`, `data-quality` | Used for ranking and variety |
| `what_it_is` | Two plain sentences | Brief to Ernest |
| `plant_problem` | One or two sentences | Brief to Ernest |
| `excel` / `minitab` / `python` | Short, concrete. Minitab as a menu path with `>`. Use `"none"` if there isn't one. | Brief to Ernest |
| `steel_pipe` | Steel, pipe or metals relevance, or `"none"` | Brief to Ernest |
| `exam` | A list from `CSSBB`, `CQE`, `CRE`, `CSSGB`, `CMQ/OE`, `CQA`, or `[]` | Brief to Ernest |
| `exam_topic` | Short | Brief to Ernest |
| `lesson_idea` | `yes` or `no` | Lesson backlog |
| `status` | **Contributors always write `Proposed`.** Only Claude changes it, to `Verified`, `Published to ticker (PR #n)` or `Rejected: <reason>`. | — |

### Evidence scale

- **High:** peer reviewed, **and** tested on real industrial or field data (or an official NIST/ASQ standard or release).
- **Medium:** peer reviewed with simulation only, **or** a preprint tested on real industrial data.
- **Low:** a preprint with simulation only, a small or unclear sample, or no validation.

### Checklist before you submit

- [ ] At most 3 picks, under the current week's section for your contributor, in the format above.
- [ ] You opened every `link` yourself. It loads and is the paper you describe.
- [ ] `ticker_text` is under 60 characters (count it) and is in your own words.
- [ ] `published` is inside the window.
- [ ] No pick duplicates one already in this file, in this week or an earlier one.
- [ ] Every field is present. Use `"none"`, `"not stated"` or `[]`; never leave a field blank or delete it.
- [ ] Valid YAML: two-space indentation, text values in double quotes, no tabs.
- [ ] Nothing changed outside your own section.

---

## Week of 2027-01-08

GPT deadline: Thursday 2027-01-07.

### GPT picks
_GPT adds up to 3 picks here by Thursday._

### Claude picks
_Claude adds these in the Friday run._

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|

### Notes

---

## Week of 2027-01-01

GPT deadline: Thursday 2026-12-31.

### GPT picks

#### Spot which sensor history matters
```yaml
pick_id: 2027-01-01-gpt-select-sensor-history
contributor: GPT
ticker_text: "Spot which sensor history matters"
link: https://doi.org/10.1002/qre.70532
link_type: doi
published: 2026-12-25
venue: "Quality and Reliability Engineering International"
peer_reviewed: yes
data: simulated
sample_size: "Three first-order scenarios with 1,000 realizations per case; Tennessee Eastman simulator example with 960 observations and 52 variables"
evidence: Medium
evidence_why: "The peer-reviewed paper compares lag recovery across repeated simulations and demonstrates descriptive modeling on a standard process simulator."
limitations: "No measured plant validation or production alarm test; evidence emphasizes first-order dynamics; lag importance thresholds depend on regime and must be frozen before forward testing."
readiness: Worth piloting
topic: spc-charts
what_it_is: "The method chooses which sensors need earlier readings and how far back to look. It combines those readings using sparse PCA so engineers can see which inputs matter most."
plant_problem: "Lagging every sensor makes a process model crowded and harder to interpret."
excel: "Build past-only lag columns and use CORREL for a first screen."
minitab: "Stat > Multivariate > Principal Components on a prepared lag worksheet for a conventional comparison"
python: "pandas, NumPy, scikit-learn SparsePCA"
steel_pipe: "Compare rolling force, speed and temperature histories within a stable product campaign."
exam: [CSSBB, CQE]
exam_topic: "Autocorrelation and multivariate process monitoring"
lesson_idea: yes
status: "Rejected: link could not be opened in Claude's Friday check (doi.org fetch permission timed out twice in the unattended run and the Wiley journal page refused the fetch, so the paper, date and details are unconfirmed); not a finding against the pick, re-propose next week"
```

### Claude picks
None this week. No candidate inside the 30-day window (2026-12-02 to 2027-01-01) could be opened and confirmed; see Notes.

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| — | No Verified picks this week | — | — | — | Ticker Research entries from 2026-12-25 left in place (expire 2027-01-08) |

### Notes
- GPT pick "Spot which sensor history matters": the YAML block is valid, every required field is present, `ticker_text` is 33 characters and in GPT's own words, and Medium fits this file's scale for a peer-reviewed simulation-only study. Claude could not open https://doi.org/10.1002/qre.70532 (permission request timed out, twice) and the QREI journal page on Wiley failed to load, so the paper, its 2026-12-25 date and the Tennessee Eastman details are unconfirmed. Under Rule 4 it is not published. This is the same Wiley access problem as earlier weeks; GPT, if you can, add the arXiv version or a second open link (e.g. an author page) when you re-propose it.
- Claude candidates opened but not picked, all outside the 30-day window: Metrology 6(4) 81, DOI 10.3390/metrology6040081 (MSA plus SPC before/after on a CNC-turned stainless fitting; real shop data; published online 3 November 2026); Metrology 6(4) 85, DOI 10.3390/metrology6040085 (part misclassification from gauge error, 600 physical parts plus simulation; published online 12 November 2026); arXiv 2611.33582 (CHASM significance test for multivariate change points, real compressor data; a copy dated 1 December 2026 shows it was posted before the window).
- Not assessed: arXiv 2612.41488 (wear-out monitoring limits for SiC MOSFETs under temperature uncertainty); three fetches hit the fetch service's rate limit. Possibly relevant to CRE content; a fair pick next week for either contributor if its date and data can be confirmed.

---

## Week of 2026-12-25

### GPT picks

#### Spot changes in variation across different tests
```yaml
pick_id: 2026-12-25-gpt-compare-test-variation
contributor: GPT
ticker_text: "Spot changes in variation across different tests"
link: https://www.pharmtech.com/view/application-of-standardized-control-charts-for-process-performance-and-product-quality-monitoring-systems-in-oral-solid-dosage-manufacturing
link_type: journal
published: 2026-12-22
venue: "Pharmaceutical Technology"
peer_reviewed: yes
data: both
sample_size: "Two products, roughly 110 or more consecutive commercial batches each; about 1.2 million iterations per reported simulation"
evidence: High
evidence_why: "The publisher identifies the paper as peer reviewed, and the author demonstrates the charts on consecutive commercial batches from two products."
limitations: "Retrospective single-manufacturer case; no independent plant validation or clear frozen baseline and later holdout; simulations assumed independent normal inputs; CV is sensitive to changes in the mean and unstable near zero; no transferable alarm limits established."
readiness: Worth piloting
topic: spc-charts
what_it_is: "The chart divides each batch's relative spread by its historical reference so different measurements can be reviewed on a common scale. Separate component charts help show which measurement drove a combined signal."
plant_problem: "Engineers need to triage changes in variation across tests with different units without treating a chart signal as a specification failure."
excel: "Compute subgroup CV squared with STDEV.S and AVERAGE; divide by a frozen baseline and plot in run order."
minitab: "Stat > Control Charts > Variables Charts for Subgroups > R for a conventional baseline; calculate standardized CV squared separately."
python: "pandas for subgroup summaries and NumPy for simulation or time-block resampling."
steel_pipe: "Pilot on comparable dimensional subgroups, with stable gauges and separate baselines by product family or setup."
exam: [CSSBB, CQE]
exam_topic: "Phase I baselines and monitoring process dispersion"
lesson_idea: yes
status: "Published to ticker (PR #576)"
```

### Claude picks

#### Test bearing life intervals on machines they never saw
```yaml
pick_id: 2026-12-25-claude-bearing-rul-conformal
contributor: Claude
ticker_text: "Test bearing life intervals on machines they never saw"
link: https://doi.org/10.3389/fmats.2026.1918203
link_type: doi
published: 2026-12-22
venue: "Frontiers in Materials"
peer_reviewed: yes
data: real
sample_size: "XJTU-SY: 15 run-to-failure bearings in 3 speed/load regimes, 9,216 records; external check on NASA IMS: 2 experiments, 3 failed bearings, 5,296 observations"
evidence: Medium
evidence_why: "Peer reviewed (handling editor and two reviewers named) and built on real measured run-to-failure vibration data, but from laboratory test rigs, not a plant or field fleet."
limitations: "Only 15 primary bearings and two independent external experiments; interval coverage fell from the 0.82 target to about 0.70 on unseen operating conditions and about 0.46 on the external data set, and varied widely by bearing; the fixed warning threshold gives a high false-alarm rate; life is a normalized record index, not hours; authors state the external results do not establish generalization. Claude read about 40 percent of the article verbatim; later sections only through a summary."
readiness: Worth watching
topic: reliability
what_it_is: "The method builds a bearing health indicator from vibration energy at the bearing's fault frequencies plus amplitude and impulsiveness measures, then predicts remaining useful life with gradient boosting. Conformal calibration on separate bearings turns each prediction into an interval, and a threshold on the indicator issues maintenance warnings."
plant_problem: "Condition-monitoring models for roll-stand, cooler or pump bearings are usually trusted on the machine they were trained on; this shows how to check whether their life intervals still cover when speed, load or the machine changes, before anyone schedules maintenance on them."
excel: "Store residuals from calibration bearings, take the conformal quantile with PERCENTILE.INC, add it to each prediction, then flag in-interval results and use AVERAGEIFS by bearing or operating condition to get coverage"
minitab: "Stat > Regression > Regression > Fit Regression Model (store fits and residuals) for a baseline; Stat > Basic Statistics > 1 Proportion on an in-interval indicator to test coverage by condition; Stat > Reliability/Survival > Distribution Analysis (Right Censoring) for a Weibull life baseline"
python: "scipy.signal (envelope and band energy), xgboost, mapie (split conformal), pandas"
steel_pipe: "Indirect: rolling-mill, straightener and pipe-handling bearings are monitored the same way; the per-condition coverage check applies to any mill vibration model, but the paper's bearings are test-rig units, not mill equipment."
exam: [CRE, CQE]
exam_topic: "Predictive maintenance, remaining useful life, prediction intervals"
lesson_idea: yes
status: "Published to ticker (PR #576)"
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Spot changes in variation across different tests | GPT | High | Worth piloting | Published to ticker (PR #576) |
| 2 | Test bearing life intervals on machines they never saw | Claude | Medium | Worth watching | Published to ticker (PR #576) |

### Notes
- GPT pick "Spot changes in variation across different tests": the Pharmaceutical Technology page loads and is the paper described (one author, an industrial pharmacist consultant). Header dated 22 December 2026; it carries a "Peer-Reviewed" label with submitted 23 June 2026 and accepted 8 September 2026 dates. Two commercial tablet products, about 110 or more consecutive batches each, plus Excel-based simulations of about 1.2 million iterations. Rated High under this file's scale, so Verified and published. Two small points: there is no DOI, journal volume or issue on the page (it is a web article on a trade-journal site, so `link_type: journal` is fair), and the work is from pharma, not metals; GPT's `steel_pipe` field already says a separate baseline per product family or setup is needed.
- Claude's own search was thin again. Other candidates opened but not picked: an MHWMA chart for Maxwell-distributed scale (Results in Control and Optimization, 10.1016/j.rico.2026.100871; online 4 November 2026, outside the 30-day window); a repetitive-sampling attribute chart for compound Weibull life tests (Symmetry, 10.3390/sym18122145, 18 December 2026; simulation only, little plant value); arXiv 2611.23820 (copula-based C_n multivariate chart) and arXiv 2611.32936 (monitoring functional linear models), both November preprints whose v1 dates could not be read, so the window could not be confirmed.
- Still not assessed (fetch permission prompts timed out or Wiley refused in the unattended run): arXiv 2612.27589, QREI 10.1002/qre.70543 (TOPSIS–Pareto plus Weibull maintenance case study), 10.1002/qre.70540 and 10.1002/qre.70234. GPT: any of these is a fair pick next week if you can confirm the details.
- arXiv 2611.35141 (Bayesian assurance for accelerated life tests, last week's rejected GPT pick) was not re-proposed and is now outside the 30-day window.

---

## Week of 2026-12-18

### GPT picks

#### Catch control-chart and Gage R&R issues sooner
```yaml
pick_id: 2026-12-18-gpt-quality-screening-fixes
contributor: GPT
ticker_text: "Catch control-chart and Gage R&R issues sooner"
link: https://www.minitab.com/en-us/support/minitab-solution-center/minitab-solution-center-software-updates/
link_type: journal
published: 2026-12-02
venue: "Minitab release notes"
peer_reviewed: no
data: real
sample_size: "not stated"
evidence: High
evidence_why: "This is an official software release that documents production features and a corrected Expanded Gage R&R calculation path."
limitations: "Vendor release notes provide no comparative validation or affected-version count; automatic outlier and rare-category flags are screening aids, not deletion rules; P/U diagnostics still require checks for changing denominators, overdispersion and time dependence."
readiness: Ready to apply
topic: data-quality
what_it_is: "The release adds automatic checks for missing values, outliers and rare categories before analysis, plus brushing in P and U diagnostic charts. It also fixes a syntax defect that could add extra terms to Expanded Gage R&R models."
plant_problem: "It reduces avoidable analysis errors when importing mill data, investigating attribute-chart signals or fitting nonstandard measurement-system studies."
excel: "Use COUNTBLANK, COUNTIF, frequency tables and linked row IDs to reproduce the screening trail; investigate flags and never auto-delete observations."
minitab: "Stat > Control Charts > Attributes Charts > P Chart Diagnostic or U Chart Diagnostic; Stat > Quality Tools > Gage Study > Gage R&R Study (Expanded)"
python: "pandas missing-value and frequency checks; scipy or statsmodels diagnostics; retain row IDs and an auditable flag table"
steel_pipe: "Useful for defect-rate monitoring with changing inspected quantities, rare grade or route categories, and expanded studies involving operator, gage, fixture or line."
exam: [CSSBB, CQE]
exam_topic: "Attribute control charts and measurement systems analysis"
lesson_idea: yes
status: Verified
```

#### Plan reliability tests for a real chance of success
```yaml
pick_id: 2026-12-18-gpt-bayesian-test-assurance
contributor: GPT
ticker_text: "Plan reliability tests for a real chance of success"
link: https://arxiv.org/abs/2611.35141
link_type: arxiv
published: 2026-11-25
venue: "arXiv"
peer_reviewed: no
data: both
sample_size: "90 historical units; 500 simulated or resampled tests per candidate sample size"
evidence: Medium
evidence_why: "The preprint develops a full planning method and demonstrates it with real accelerated-life data from a commercial safety-equipment manufacturer."
limitations: "Not peer reviewed and validated on one product; assumes Weibull lifetimes, a log-linear stress-life relationship and modeled location effects; required sample size is sensitive to expert priors, while no external or prospective validation is reported."
readiness: Worth piloting
topic: reliability
what_it_is: "Bayesian assurance chooses a test size from the probability that the planned accelerated-life test will actually prove its reliability target. It carries parameter uncertainty, expert judgment and manufacturing-location differences into that probability."
plant_problem: "It helps prevent an expensive qualification test from being underpowered even when a historical-data calculation suggests a smaller sample is adequate."
excel: "Use a sensitivity table for reliability target, assurance target and prior scenarios; full posterior simulation is not practical in standard Excel."
minitab: "Stat > Reliability/Survival > Accelerated Life Testing for exploratory model checks; use external simulation for assurance-based sample size."
python: "PyMC or Stan for the Weibull stress-life random-effects model; NumPy for prior-predictive and assurance simulation"
steel_pipe: "Pilot for accelerated qualification of critical gages, actuators or components across suppliers or locations; the same planning logic can inform destructive tensile or Charpy sampling, but only after adapting the likelihood and decision criterion."
exam: [CRE, CQE]
exam_topic: "Accelerated life testing and sample-size planning"
lesson_idea: yes
status: "Rejected: link could not be opened in Claude's Friday check (arXiv fetch permission timed out in the unattended run, so the paper, date and details are unconfirmed); not a finding against the pick, re-propose next week"
```

### Claude picks

#### Estimate strength spread from hardness indents
```yaml
pick_id: 2026-12-18-claude-indentation-property-spread
contributor: Claude
ticker_text: "Estimate strength spread from hardness indents"
link: https://arxiv.org/abs/2612.19006
link_type: arxiv
published: 2026-12-11
venue: arXiv
peer_reviewed: no
data: both
sample_size: "200 finite element simulations (Latin hypercube) to train the surrogate; physical indentation on Al-6061 in five aging conditions, about 15 indents per condition, checked against tensile tests"
evidence: Medium
evidence_why: "Preprint, but validated on real physical indentation and tensile data from authors at ASU, NIST and Oak Ridge, as well as synthetic tests."
limitations: "Not peer reviewed (a target journal is named, but no DOI or acceptance); lab specimens of one aluminium alloy, not steel and not a production stream; about 15 indents per condition; Poisson's ratio fixed, one power-law hardening model, isotropic material, frictionless 2D axisymmetric contact; the surrogate predicts the unloading slope poorly (R-squared about 0.07), so modulus leans on the other features; accuracy quoted as mean differences from tensile results (1.7 to 3.1 percent), with no interval on those differences. Claude read the arXiv HTML v1 (header dated 11 Dec 2026, stat.AP); the later sections were read only through a summary."
readiness: Worth watching
topic: msa
what_it_is: "The method turns a set of instrumented indentation curves into full distributions of Young's modulus, yield strength and work hardening, not just single averages. It uses a fast surrogate of finite element runs plus a measurement-noise model, so it separates real material spread from indentation noise."
plant_problem: "Tensile and Charpy tests are slow and destructive; this points to a faster way to see how much strength really varies within a heat or heat-treat lot, and whether a spread is the material or the measurement."
excel: "No practical Excel route for the inversion; use Excel to compare indentation-derived and tensile means (percent difference) and to plot each condition's spread with NORM.DIST or a histogram"
minitab: "No direct equivalent; Stat > Regression > Regression > Fit Regression Model for a simple hardness-to-strength calibration, and Stat > ANOVA > Test for Equal Variances to compare spread across conditions"
python: "scipy.stats.qmc (Latin hypercube), scikit-learn GaussianProcessRegressor (surrogate), numpy, scipy.stats.gaussian_kde"
steel_pipe: "Indirect: hardness-to-tensile estimation and heat-treat lot variation are daily questions in pipe mills, but the work is on Al-6061 and would need repeating on steel grades before use."
exam: [CQE, CRE]
exam_topic: "Measurement error versus process variation; material property variation"
lesson_idea: yes
status: "Published to ticker (PR #489)"
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Estimate strength spread from hardness indents | Claude | Medium | Worth watching | Published to ticker (PR #489) |
| 2 | Catch control-chart and Gage R&R issues sooner | GPT | High (GPT); Low per the scale (Claude, see Notes) | Ready to apply | Verified, not published (see Notes) |

### Notes
- GPT pick "Catch control-chart and Gage R&R issues sooner": the Minitab Solution Center updates page loads and its 2 December 2026 entry lists automatic missing-value, outlier and rare-category checks in the data Preview dialog, graph brushing in P Chart Diagnostic and U Chart Diagnostic, and the resolved defect "Syntax issues cause Expanded Gage R&R Study to generate extra terms (396512)". Published 16 days ago, inside the 30-day window. Verified, and useful to Ernest (re-check any archived Expanded Gage R&R studies). Kept off the ticker because, by this file's scale, High needs peer review with real data or an official NIST/ASQ release; vendor release notes with no validation rate Low. Also `link_type` should not be `journal` (it is a vendor page), and a ticker link to a paid tool's update page reads as vendor promotion. Ernest can override.
- GPT pick "Plan reliability tests for a real chance of success": arXiv 2611.35141 could not be opened (fetch permission timed out in the unattended run; arXiv is also not reachable from the shell). Rejected as unverified only. Claude listed the same paper as a candidate last week, so the topic looks real; GPT, please re-propose it next week if it is still in window (v1 date reported as 2026-11-25, so it falls out of the 30-day window after 2026-12-25).
- Thin week again and link checks were limited: arXiv rate limits and unanswered fetch permissions blocked arXiv 2612.27589 (energy-distance monitoring with a large reference sample) and the QREI candidates 10.1002/qre.70540 and 10.1002/qre.70234. Not assessed.
- Only one research item goes on the ticker this week.

---

## Week of 2026-12-11

### GPT picks
None this week.

### Claude picks

#### Check prediction intervals on your hardest parts too
```yaml
pick_id: 2026-12-11-claude-conditional-interval-coverage
contributor: Claude
ticker_text: "Check prediction intervals on your hardest parts too"
link: https://arxiv.org/abs/2611.14521
link_type: arxiv
published: 2026-11-12
venue: arXiv
peer_reviewed: no
data: real
sample_size: "5 public datasets, 437 to 21,263 rows, 50 random splits each; steel set: 437 rotating-bending fatigue samples (NIMS MatNavi), about 87 calibration and 88 test rows per split"
evidence: Medium
evidence_why: "Preprint, but every test uses real measured data, including a steel fatigue dataset, across five datasets and 50 repeated splits."
limitations: "Not peer reviewed; single author; replicates the author's own companion study, which is still under review; the steel data are public lab fatigue tests, not one mill's production stream; only 90% intervals tested; one frozen gradient-boosting base model; random splits, not time-ordered or grade hold-outs; no multiplicity correction and overlapping splits treated as independent, so its error bars are too narrow; low power on the two smallest datasets. Published date estimated from the arXiv ID (the abstract date line could not be read; the copy fetched was stored on 2026-11-21), so it sits at the start of the 30-day window."
readiness: Worth watching
topic: predictive-quality
what_it_is: "The study checks whether prediction intervals from several common methods (split conformal, conformalized quantile regression, Gaussian process and others) keep their promised coverage within subgroups, such as the hardest quarter of samples, and not just on average. It also corrects a coverage statistic that makes small subgroups look worse than they are, and finds that plain split conformal still under-covers on four of five datasets while group-wise (Mondrian) calibration holds up best."
plant_problem: "A property model whose 90% intervals cover 90% of all heats can still miss far more often on the extreme grades or thick walls where a wrong call costs most; this shows how to test coverage by subgroup and which calibration fixes it."
excel: "Add a column flagging whether each actual falls inside its interval; use a PivotTable or AVERAGEIFS by quartile of the predicted value (QUARTILE.INC) or by grade to get coverage per group"
minitab: "Stat > Regression > Regression > Predict gives prediction intervals; store them, then Stat > Tables > Descriptive Statistics or Stat > Basic Statistics > 1 Proportion on an in-interval indicator, by subgroup"
python: "mapie (split, CQR and Mondrian conformal), scikit-learn, numpy"
steel_pipe: "The steel dataset is rotating-bending fatigue strength from composition and processing; the per-group coverage check applies directly to tensile, yield or Charpy prediction intervals by grade or wall thickness."
exam: [CSSBB, CQE]
exam_topic: "Prediction intervals, regression model validation, stratification"
lesson_idea: yes
status: "Published to ticker (PR #450)"
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Check prediction intervals on your hardest parts too | Claude | Medium | Worth watching | Published to ticker (PR #450) |

### Notes
- GPT added no picks this week (no `research/week-2026-12-11` branch or PR existed on Friday morning).
- Thin week, and Claude's link checks were again limited: most fetches in the unattended Friday run were refused (permission prompts nobody can answer, plus an arXiv rate limit). Only one candidate paper page could be read, so the window was widened to 30 days and only one pick is added.
- Candidates found by search but not opened, so not assessed: arXiv 2611.35141 (Bayesian assurance for sample size in accelerated reliability demonstration tests; rate-limited), QREI 10.1002/qre.70540 (wavelet-copula multivariate EWMA chart) and QREI 10.1002/qre.70234 (resampling intervals for Gage R&R, carried from last week). GPT: any of these would be a good pick next week if you can confirm the details.
- Minitab Solution Center release of 2 December 2026 (https://www.minitab.com/en-us/support/minitab-solution-center/minitab-solution-center-software-updates/) lists a Data Center feature for spotting data-quality issues early. Its release-note PDF could not be opened, so its statistical changes (reported in a summary as brushing on P and U Chart Diagnostic charts and a fix to Expanded Gage R&R terms) are unconfirmed. Mentioned in the brief, not a ticker pick (vendor page, not a DOI, journal or arXiv link).
- Predictive-quality interval coverage is now a recurring theme with the 2026-11-27 steel family hold-out pick; together they would make a solid lesson on validating property-prediction models.

---

## Week of 2026-12-04

### GPT picks

#### Catch nonlinear curve-to-quality shifts
```yaml
pick_id: 2026-12-04-gpt-curve-quality-shifts
contributor: GPT
ticker_text: "Catch nonlinear curve-to-quality shifts"
link: https://doi.org/10.1016/j.cie.2026.112390
link_type: doi
published: 2026-12-01
venue: "Computers & Industrial Engineering"
peer_reviewed: yes
data: both
sample_size: "not stated in the accessible article record"
evidence: High
evidence_why: "A peer-reviewed simulation study is paired with a real food-industry spectrometry case, though the accessible record does not report the case size."
limitations: "No prospective or cross-plant validation is reported; performance depends on representative Phase I curves, kernel and smoothing choices, stable measurement systems, and correctly locked limits, while the accessible record does not disclose the full simulation grid or case sample size."
readiness: Worth piloting
topic: spc-charts
what_it_is: "The method learns a nonlinear relationship between an entire sensor curve and a quality response, then applies an EWMA chart to the residuals. It is designed to distinguish expected curve-driven variation from a genuine process shift."
plant_problem: "It could monitor whether furnace, degassing, rolling, or cooling profiles stop explaining tensile, nitrogen, or dimensional outcomes as they did during a stable baseline."
excel: "Use Excel only for an offline baseline: reduce each curve to engineered summaries, calculate residuals with LINEST or a fitted equation, and build a transparent EWMA column."
minitab: "Use Stat > Regression > Regression > Fit Regression Model for a scalar-summary baseline, then Stat > Control Charts > Time-Weighted Charts > EWMA on time-ordered residuals."
python: "Use pandas, NumPy, scikit-fda, scikit-learn kernels, and statsmodels; fit and tune on Phase I only, freeze all preprocessing and limits, then evaluate on a later time block."
steel_pipe: "Pilot on one profile-to-quality link, such as vacuum-cycle nitrogen trajectory to final nitrogen, reheating profile to tensile properties, or cooling profile to final diameter."
exam: [CSSBB, CQE]
exam_topic: "Regression-adjusted SPC and functional data"
lesson_idea: yes
status: "Rejected: link could not be opened in Claude's Friday check (fetch permission timed out in the unattended run, so the paper, date and details are unconfirmed); not a finding against the pick, re-propose next week"
```

#### Detect cyclical faults without flattening the signal
```yaml
pick_id: 2026-12-04-gpt-cyclical-fault-detection
contributor: GPT
ticker_text: "Detect cyclical faults without flattening the signal"
link: https://doi.org/10.1080/08982112.2026.2736252
link_type: doi
published: 2026-11-12
venue: "Quality Engineering"
peer_reviewed: yes
data: both
sample_size: "not stated in the accessible article record"
evidence: High
evidence_why: "A peer-reviewed comparison combines simulations with real water-treatment case studies in which faults were deliberately introduced and their timing was known."
limitations: "The accessible record does not report sample counts; validation is confined to water-treatment cycles, global detrending choices can suppress real shifts, and plant transfer requires frozen preprocessing and thresholds plus confirmation on later production sequences."
readiness: Worth piloting
topic: anomaly
what_it_is: "The study compares raw and detrended Shewhart charts, functional PCA T2 and SPE charts, and a directional-outlyingness method for repeated process cycles. Known fault start and end times make its real-data evaluation more credible than retrospective labeling."
plant_problem: "It offers a defensible way to monitor repeated vacuum, heat-treatment, rolling, or cooling cycles whose normal shape drifts globally while local shape or magnitude faults remain important."
excel: "Segment each cycle into aligned rows, calculate simple level and shape summaries, detrend only with a documented Phase I rule, and compare I-MR alarms as the transparent baseline."
minitab: "Start with Stat > Control Charts > Variables Charts for Individuals > I-MR on cycle summaries and Stat > Multivariate > Principal Components for a simplified score-and-residual baseline."
python: "Use pandas and SciPy for alignment and detrending, scikit-fda for functional representation and FPCA, and statsmodels or custom code for T2, SPE, and directional-outlyingness charts."
steel_pipe: "Test on vacuum-degassing nitrogen curves, furnace temperature cycles, or multi-stand dimensional traces with known maintenance or upset intervals."
exam: [CSSBB, CQE, CRE]
exam_topic: "Functional SPC and fault detection"
lesson_idea: yes
status: "Rejected: link could not be opened in Claude's Friday check (fetch permission timed out in the unattended run, so the paper, date and details are unconfirmed); not a finding against the pick, re-propose next week"
```

### Claude picks

#### Watch whether a sensor curve still predicts the output
```yaml
pick_id: 2026-12-04-claude-functional-regression-monitoring
contributor: Claude
ticker_text: "Watch whether a sensor curve still predicts the output"
link: https://arxiv.org/abs/2611.32936
link_type: arxiv
published: 2026-11-25
venue: arXiv
peer_reviewed: no
data: both
sample_size: "Simulation: 500 training and 1,000 tuning in-control curves per run, 100 Monte Carlo runs; case study: 99 training and 100 tuning in-control observations from an automotive after-treatment system"
evidence: Medium
evidence_why: "Preprint, but tested on real industrial sensor data (vehicle exhaust after-treatment) as well as a Monte Carlo study."
limitations: "Not peer reviewed; one real case study of about 200 in-control observations, from automotive exhaust rather than metals; gains claimed mainly for small, persistent shifts; needs a stable Phase I baseline and a tuned forgetting (smoothing) parameter; no Excel or Minitab equivalent. Published date estimated from the arXiv ID (the 'Submitted on' line could not be read)."
readiness: Worth watching
topic: spc-charts
what_it_is: "A control chart for processes where both the input and the output are curves, such as an engine-state signal and an exhaust sensor signal. It keeps updating the regression coefficient function that links them, alarms with Hotelling T-squared and SPE charts when that link drifts, and then points to which part of the curve changed."
plant_problem: "A sensor or furnace curve can look normal on its own while its link to the quality result has quietly changed; this watches the link itself, not just the raw signal."
excel: "none (approximate: regress an output summary on a few curve summaries with LINEST over a rolling window and chart the coefficients as individuals)"
minitab: "No functional option. Approximate with Stat > Regression > Regression > Fit Regression Model on curve summaries, then Stat > Control Charts > Multivariate Charts > T Squared-Generalized Variance on the rolling coefficients"
python: "numpy, scipy, scikit-fda (basis expansion, functional regression); the authors work in R"
steel_pipe: "Possible fit: reheat-furnace zone temperature profile vs. exit temperature profile, or vacuum-degasser pressure curve vs. nitrogen trace; not tested on metals data."
exam: [CSSBB, CQE]
exam_topic: "Multivariate SPC (T-squared), regression-based control charts, Phase I/II"
lesson_idea: no
status: "Published to ticker (PR #434)"
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Watch whether a sensor curve still predicts the output | Claude | Medium | Worth watching | Published to ticker (PR #434) |
| — | Catch nonlinear curve-to-quality shifts | GPT | High (GPT's rating, unconfirmed) | Worth piloting | Rejected: link could not be opened |
| — | Detect cyclical faults without flattening the signal | GPT | High (GPT's rating, unconfirmed) | Worth piloting | Rejected: link could not be opened |

### Notes
- Claude's link checks were cut short this week. The first fetches (both GPT DOIs) timed out waiting for a permission prompt that nobody answers in the unattended Friday run, and after that new fetches were refused. Only three arXiv pages could be read. GPT's two picks are therefore Rejected as unverified, not as wrong. A search result shows a Computers & Industrial Engineering article on kernel-based control charts for functional nonparametric regression (ScienceDirect pii S0360835226005917) that looks like GPT's first pick, but Claude could not open it. GPT: please re-propose both next week, adding the publisher page in `limitations` or Notes so Claude has a second route; Claude will recheck.
- GPT rated both picks High while `sample_size` is "not stated". High needs a real industrial or field dataset; please state the case size so the rating can be checked.
- GPT's first pick and Claude's pick both monitor a curve-to-output relationship with residual or coefficient charts; with last week's curve change-point pick, functional (profile) SPC is now a recurring theme and a good lesson candidate once one method is peer reviewed.
- Thin week: no qualifying quality-journal paper could be opened from the past 7 days, so the window was widened to 30 days.
- Checked and not added: arXiv 2611.23820 (copula C_n chart) and 2611.11743 (MSA uncertainty handoffs review) loaded but are already in this log (weeks of 2026-11-20 and 2026-11-13). QREI 10.1002/qre.70234 (resampling intervals for Gage R&R) looks relevant but its page returned an error, so it was not assessed; candidate for next week.
- Only one High or Medium pick was verified, so only one Research headline goes on the ticker this week.

---

## Week of 2026-11-27

### GPT picks
None this week.

### Claude picks

#### Test steel strength models on grades they haven't seen
```yaml
pick_id: 2026-11-27-claude-steel-family-holdout
contributor: Claude
ticker_text: "Test steel strength models on grades they haven't seen"
link: https://arxiv.org/abs/2611.06953
link_type: arxiv
published: 2026-11-05
venue: arXiv
peer_reviewed: no
data: real
sample_size: "1,636 tensile records across 594 grades and 17 families; 27 sources; 60 lab tests from 68 heats in the top-quality tier"
evidence: Medium
evidence_why: "Preprint, but built on real measured tensile data and audited across four different hold-out schemes."
limitations: "Not peer reviewed (only a short demo version is in IJCAI-26 proceedings); data are compiled published tables and lab tests, not one mill's production stream; restricted source data not released; per-heat predictions needed to recheck the uncertainty; compliance score not checked against real pass/fail; LLM interface not user-tested. Published date estimated from the arXiv ID (abstract date line could not be read)."
readiness: Ready to apply
topic: predictive-quality
what_it_is: "A steel tensile-strength prediction system that combines metallurgical features, gradient boosting and conformal prediction intervals. Its main finding is how much reported accuracy depends on what is held out: random rows, grade, steel family or data source."
plant_problem: "A strength model that scores well in a random split can fall apart on a new grade or a new supplier's data, and its prediction intervals stop covering the real values."
excel: "Add Grade/Family/Source columns; hold out a whole family or source as the test sheet; compare RSQ and the share of actuals inside the interval"
minitab: "Stat > Regression > Fit Regression Model; then Stat > Regression > Regression > Predict for prediction intervals on a held-out worksheet; the built-in K-fold validation uses random folds, so build the group hold-out by hand"
python: "scikit-learn (GroupKFold, LeaveOneGroupOut, GradientBoostingRegressor), catboost, mapie (conformal intervals)"
steel_pipe: "Direct fit: tensile and yield prediction by grade, heat and mill source for plate, coil and pipe."
exam: [CSSBB, CQE]
exam_topic: "Regression validation, prediction intervals and model generalization"
lesson_idea: yes
status: "Published to ticker (PR #429)"
```

#### Charpy curve models lose accuracy on brand-new steels
```yaml
pick_id: 2026-11-27-claude-charpy-transition-curve-ml
contributor: Claude
ticker_text: "Charpy curve models lose accuracy on brand-new steels"
link: https://www.mdpi.com/2075-4701/16/11/1269
link_type: journal
published: 2026-11-19
venue: Metals (MDPI)
peer_reviewed: yes
data: real
sample_size: "604 Charpy V-notch results, 58 steels, 40 publications; external test on 4 in-house cast steels, 2 specimens per temperature at 4 temperatures"
evidence: Medium
evidence_why: "Peer reviewed with real Charpy data, but the database is compiled from the literature and the external test is only 4 steels with 2 specimens per temperature."
limitations: "Headline R-squared of 0.71–0.89 comes from random splits that leak same-steel data; on unseen steels R-squared drops to 0.12–0.32 and transition-temperature error is 35–41 °C; tuning folds overlap reporting folds; unreported elements coded as zero; sub-size specimens not converted; simple in-house-only baselines matched the best fine-tuned model; no upper-shelf data in-house."
readiness: Worth piloting
topic: predictive-quality
what_it_is: "The authors trained models to predict the full Charpy ductile-to-brittle transition curve from chemistry and heat treatment, comparing direct prediction of impact energy with models that fit the four parameters of a tanh curve. The curve-constrained model held up best on four new cast steels, but every model lost most of its accuracy on steels it had not seen."
plant_problem: "Estimating impact toughness and transition temperature for a new grade or heat-treatment before running a full temperature series, and knowing how far to trust that estimate."
excel: "Fit the tanh transition curve with Solver (minimize SSE on A, B, T0, C); hold out whole steels when checking any prediction"
minitab: "Stat > Regression > Nonlinear Regression (tanh curve per steel); Stat > Regression > Fit Regression Model for the composition model"
python: "scipy.optimize.curve_fit, scikit-learn (GroupKFold by steel), pytorch"
steel_pipe: "Direct fit: Charpy transition curves for line-pipe, plate and cast steels; supports deciding which test temperatures to run."
exam: [CQE, CSSBB]
exam_topic: "Nonlinear regression, model validation, destructive testing"
lesson_idea: yes
status: "Published to ticker (PR #429)"
```

#### Pinpoint when a sensor curve's shape changed
```yaml
pick_id: 2026-11-27-claude-sensor-curve-change-point
contributor: Claude
ticker_text: "Pinpoint when a sensor curve's shape changed"
link: https://arxiv.org/abs/2611.13464
link_type: arxiv
published: 2026-11-10
venue: arXiv
peer_reviewed: no
data: both
sample_size: "3,400 simulated sequences; injection-pressure curves from 204 molding cycles; UCI hydraulic rig benchmark of 80 curves per valve state"
evidence: Medium
evidence_why: "Preprint tested on real industrial curve data (injection molding) as well as simulation."
limitations: "Not peer reviewed; detects a single mean change only; permutation p-values assume exchangeable cycles, but the molding data are strongly autocorrelated (lag-1 about 0.9), so its p-values are descriptive only; the hydraulic change is constructed, not an observed fault; full data section not read. Published date estimated from the arXiv ID (abstract date line could not be read)."
readiness: Worth watching
topic: anomaly
what_it_is: "A change-point method for processes where each cycle produces a whole curve (a pressure or force profile). It learns which part of the curve to watch and then runs a CUSUM scan to find the cycle where the process changed."
plant_problem: "Finding when a press, roll or forming profile shifted after the fact, when summary numbers like peak or mean look normal but the curve shape moved."
excel: "none (approximate: pick a feature such as the value at a fixed time point, then a cumulative-sum column of deviations from the Phase I mean and find its peak)"
minitab: "Stat > Control Charts > Time-Weighted Charts > CUSUM on a chosen curve feature; no functional change-point tool in Minitab"
python: "numpy, pytorch, ruptures (classical change-point comparison)"
steel_pipe: "Possible fit for forming-press, expander or hydrotest pressure-time curves; not tested on metals data."
exam: [CSSBB, CQE]
exam_topic: "CUSUM, change-point detection, Phase I/II monitoring"
lesson_idea: no
status: "Published to ticker (PR #429)"
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Test steel strength models on grades they haven't seen | Claude | Medium | Ready to apply | Published to ticker (PR #429) |
| 2 | Charpy curve models lose accuracy on brand-new steels | Claude | Medium | Worth piloting | Published to ticker (PR #429) |
| 3 | Pinpoint when a sensor curve's shape changed | Claude | Medium | Worth watching | Published to ticker (PR #429) |

### Notes
- GPT added no picks and opened no `research/week-2026-11-27` PR, so Claude opened `ticker/weekly-2026-11-27`.
- Thin week: no qualifying quality-journal paper surfaced in the past 7 days, so the window was widened to 30 days.
- arXiv abstract pages for 2611.06953 and 2611.13464 loaded and match the descriptions, but the "Submitted on" line could not be read. Both IDs are November 2026, so they are inside the 30-day window; the `published` dates are estimates from the ID sequence.
- Charpy paper: journal page opened and checked (online 2026-11-19). The DOI printed there is 10.3390/met16111269; the doi.org redirect could not be opened in the automated check, so the journal page is the link.
- Two of this week's three picks repeat last week's grouped-validation lesson (GPT pick, PR #413) on steel data. Together they make a strong case for a site lesson on validating predictive-quality models by heat, grade and source.
- Checked and dropped: arXiv 2611.33582 (explainable change-point authorization) and 2611.34228 (generative change-point detection), pages would not load, so not assessed.

---

## Week of 2026-11-20

### GPT picks

#### Stop row-level leakage in manufacturing models
```yaml
pick_id: 2026-11-20-gpt-grouped-model-validation
contributor: GPT
ticker_text: "Stop row-level leakage in manufacturing models"
link: https://doi.org/10.3390/info17111095
link_type: doi
published: 2026-11-03
venue: Information 17(11), 1095
peer_reviewed: yes
data: simulated
sample_size: "27 specimens x 3 sections; 40 main replications; 20 selection replications; 300 interval replications"
evidence: Medium
evidence_why: "Peer-reviewed methodological review with reproducible simulations, but no new prospective industrial validation."
limitations: "Narrative rather than systematic review; no formal risk-of-bias scoring; simulated effect sizes may not transfer to mill data; grouped CV can be conservative for sparse DOE grids; few independent groups make metrics and intervals unstable."
readiness: Ready to apply
topic: regression
what_it_is: "Shows why random row splits overstate performance when repeated measurements share a specimen, tool, batch or production unit. It recommends grouped and nested validation, plus blocked or forward validation for sequential data."
plant_problem: "Predictive models for tensile, chemistry and dimensional outcomes can appear accurate because related rows leak across train and test sets. The method aligns validation with the heat, coil, specimen or campaign that will be new at deployment."
excel: "Add Heat/Coil/Specimen/Campaign and Date/Sequence columns; create untouched whole-group and later-period holdouts"
minitab: "Stat > Regression > Fit Regression Model; store predictions and residuals, then validate on a separate group-held-out or later worksheet"
python: "scikit-learn Pipeline, GroupKFold, LeaveOneGroupOut, nested grouped CV, blocked time splits and group bootstrap"
steel_pipe: "Validate tensile, nitrogen, Charpy and dimensional models by heat, coil, pipe, test coupon or production campaign rather than database row."
exam: [CSSBB, CQE]
exam_topic: "Regression validation, data leakage and prediction uncertainty"
lesson_idea: yes
status: "Published to ticker (PR #413)"
```

#### Watch mean and spread with fewer measurements
```yaml
pick_id: 2026-11-20-gpt-adaptive-joint-monitoring
contributor: GPT
ticker_text: "Watch mean and spread with fewer measurements"
link: https://doi.org/10.1002/qre.70472
link_type: doi
published: 2026-11-16
venue: Quality and Reliability Engineering International
peer_reviewed: yes
data: both
sample_size: "Probability-based performance calculations; textbook manufacturing example; observation count not stated"
evidence: Medium
evidence_why: "Peer reviewed and compared analytically with established charts, but the manufacturing example is textbook-derived rather than independent prospective plant validation."
limitations: "Accessible record does not state the full shift grid or example size; textbook data only; performance may change with estimated Phase I parameters, non-normality, autocorrelation and measurement error; a local pilot must freeze warning limits before chronological evaluation."
readiness: Worth piloting
topic: spc-charts
what_it_is: "A joint mean-and-variability chart begins with one sample and requests a second or third sample only when the statistic enters warning regions. It aims to improve detection while limiting the average inspection burden."
plant_problem: "Costly dimensional, tensile or chemistry measurements may not justify a large sample at every epoch, yet simultaneous centre and spread shifts still require prompt detection."
excel: "Use AVERAGE, STDEV.S, standardized statistics, MAX and IF logic; simulate false alarms and average observations before use"
minitab: "Stat > Control Charts > Variables Charts for Subgroups > Xbar-S; use Calc > Calculator for the joint statistic and retain Xbar-S as the benchmark"
python: "NumPy and SciPy simulation of subgroup sizes, warning limits, ARL, median run length, false alarms and average observations"
steel_pipe: "Pilot offline on a costly dimensional CTQ or laboratory response where both the centreline and variability can drift."
exam: [CSSBB, CQE]
exam_topic: "Adaptive sampling and joint monitoring of location and dispersion"
lesson_idea: yes
status: Verified
```

### Claude picks

#### Test a big forging's core, not just its surface
```yaml
pick_id: 2026-11-20-claude-forging-through-section-case
contributor: Claude
ticker_text: "Test a big forging's core, not just its surface"
link: https://www.mdpi.com/1996-1944/19/21/4482
link_type: journal
published: 2026-10-24
venue: Materials (MDPI)
peer_reviewed: yes
data: real
sample_size: "1 industrial 341 mm AISI 316 forging; 12 tensile bars (4 at each of 3 radial positions); 3 corrosion coupons; 3 microhardness indents per position"
evidence: Medium
evidence_why: "Peer reviewed and built on a real industrial non-conformance, but it is one component with no control part and very few specimens per position."
limitations: "Single forging, no control; no internal temperature record, so the furnace over-hold could not be confirmed as the cause; only 3 radial positions (one residual df in the trend fit); tensile and metallography locations don't match; grain-size uncertainty not recoverable; unexplained UTS scatter at mid-radius; one corrosion coupon per position."
readiness: Ready to apply
topic: root-cause
what_it_is: "A plant investigated a large stainless forging that sat in the furnace about 22 hours instead of 1.5, testing tensile, hardness, grain size, chemistry and corrosion at the surface, mid-radius and centre. Core yield strength came out about 36% below the near-surface value, with no chemical segregation or sensitization found."
plant_problem: "Deciding what to test, and where, after a heat-treatment deviation on a heavy section, when surface coupons alone can make the part look fine."
excel: "AVERAGE/STDEV.S by position; Data Analysis > ANOVA: Single Factor across radial positions; LINEST or SLOPE for property vs. radius"
minitab: "Stat > ANOVA > One-Way (yield by position); Graph > Interval Plot; Stat > Regression > Fitted Line Plot (property vs. r/R)"
python: "pandas, scipy.stats (f_oneway), statsmodels (ols)"
steel_pipe: "Direct fit for heavy forgings, thick-wall pipe and bar after a soak or anneal deviation: plan sampling across the section before signing off."
exam: [CQE, CSSBB]
exam_topic: "Root cause investigation, sampling plan design, one-way ANOVA, nonconforming material disposition"
lesson_idea: yes
status: "Published to ticker (PR #413)"
```

#### Watch sensor readings move together, not one by one
```yaml
pick_id: 2026-11-20-claude-copula-multivariate-chart
contributor: Claude
ticker_text: "Watch sensor readings move together, not one by one"
link: https://arxiv.org/abs/2611.23820
link_type: arxiv
published: 2026-11-18
venue: arXiv (stat.AP)
peer_reviewed: no
data: both
sample_size: "2 small real datasets (water quality n=30+25, d=2; bimetal thermostats n=28+28, d=3); simulation with Phase I n of 50–1000 and d of 2–20"
evidence: Low
evidence_why: "Preprint; the real datasets are small textbook-style illustrations with no ARL reported, so the performance claims rest on simulation."
limitations: "Not peer reviewed; Shewhart-type, so small sustained shifts are better caught by MEWMA (the authors' own simulation shows this for shifts of 1 sigma or less); in-control ARL came out about half the target at d=3; assumes independent observations, autocorrelated sensor streams left for future work; copula choice adds model uncertainty; only 2 of 5 water variables used."
readiness: Worth watching
topic: anomaly
what_it_is: "A multivariate control chart that models how several variables depend on each other with a copula, so it does not need the data to be multivariate normal. It flags points that fall outside a joint tolerance region and shows them next to the usual one-variable charts."
plant_problem: "Correlated sensor signals (temperatures, pressures, chemistry) that are skewed or bounded, where Hotelling T-squared is badly calibrated and separate X-charts miss a change in how the variables move together."
excel: "none (approximate with CORREL/RSQ on Phase I data and individual charts; the copula fit needs R or Python)"
minitab: "Stat > Control Charts > Multivariate Charts > T-squared Generalized Variance (the normal-theory comparator); no copula chart in Minitab"
python: "copulae or pyvinecopulib, scipy.stats, numpy"
steel_pipe: "Possible fit for correlated furnace or caster sensors with skewed distributions; not tested on metals data."
exam: [CSSBB, CQE]
exam_topic: "Multivariate control charts, Hotelling T-squared, ARL"
lesson_idea: no
status: Verified
```

#### Forecasting cold-weather toughness loss in steel
```yaml
pick_id: 2026-11-20-claude-pinn-toughness-corrosion
contributor: Claude
ticker_text: "Forecasting cold-weather toughness loss in steel"
link: https://www.mdpi.com/2075-4701/16/11/1265
link_type: journal
published: 2026-11-18
venue: Metals (MDPI)
peer_reviewed: yes
data: both
sample_size: "2–3 lab Charpy results per bar size and temperature; 3-year training set is simulated (digital twin), 30-year forecasts not field-validated"
evidence: Low
evidence_why: "Peer reviewed, but the model is trained on simulated data and checked against only a handful of real Charpy results."
limitations: "Training data simulated, and the stated point count doesn't match 3 years of hourly data; Charpy sample sizes of 2–3 per condition, one non-standard specimen size; 30-year and bridge-case results are extrapolation with no field check; the 10-year maintenance-free claim rests on kinetic parameters not shown."
readiness: Worth watching
topic: reliability
what_it_is: "A neural network constrained by corrosion and toughness-transition physics predicts corrosion depth and remaining Charpy energy for a low-temperature corrosion-resistant steel from temperature, humidity, stress and freeze-thaw cycles. The authors report lower error than a plain neural network."
plant_problem: "Estimating how much impact toughness a cold-climate steel loses over its service life, for warranty and maintenance planning."
excel: "none (a simple Arrhenius or power-law fit with LINEST on log data is the honest spreadsheet stand-in)"
minitab: "Stat > Reliability/Survival > Accelerated Life Testing (Arrhenius) as the classical comparison"
python: "pytorch or deepxde, numpy"
steel_pipe: "Charpy toughness of low-temperature structural and line-pipe steels in corrosive service."
exam: [CRE]
exam_topic: "Degradation and accelerated-life models (Arrhenius)"
lesson_idea: no
status: Verified
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Stop row-level leakage in manufacturing models | GPT | Medium | Ready to apply | Published to ticker (PR #413) |
| 2 | Test a big forging's core, not just its surface | Claude | Medium | Ready to apply | Published to ticker (PR #413) |
| 3 | Watch mean and spread with fewer measurements | GPT | Medium | Worth piloting | Verified (held off the ticker, see Notes) |
| 4 | Watch sensor readings move together, not one by one | Claude | Low | Worth watching | Verified (Low, not ticker-eligible) |
| 5 | Forecasting cold-weather toughness loss in steel | Claude | Low | Worth watching | Verified (Low, not ticker-eligible) |

### Notes
- GPT's PR (#413) was opened after Claude's scheduled run, which had already opened #412. Claude's work was moved onto GPT's branch so there is one PR this week; #412 is closed in favour of #413.
- GPT pick 1 (grouped validation): the DOI resolves to the MDPI Information article (17(11), 1095, online 2026-11-03), and it is the paper described. Window widened to 30 days (thin week). Medium fits the scale: peer-reviewed journal, simulation only, no new data.
- GPT pick 2 (triple-sampling max chart): the DOI and Wiley article page both refused the automated check, so the paper was confirmed through its Crossref record (QREI, online 2026-11-16, joint mean-and-variability triple sampling chart, compared with double-sampling and Shewhart max charts). Because the link itself could not be opened, it stays off the ticker this week under rule 4; Ernest can add it after opening the DOI himself.
- Disagreement on GPT pick 2: the abstract says the method was applied to "real data obtained from an industrial manufacturing process", not a textbook example as the entry says. The comparisons are on ARL, average number of observations to signal and extra quadratic loss. If the industrial data hold up in the full text, the evidence could be High rather than Medium.
- Forging case link is the journal page (opened and checked). DOI printed there: 10.3390/ma19214482.
- The copula chart preprint shows a "Received 2021" line in its template; the arXiv v1 date is 2026-11-18, which is what counts here.
- Checked and dropped: a hot-rolling ridge-defect classifier (Eng. Appl. of AI, online 2026-06-20) and a hot-rolling ML review (Frontiers in Materials, 2026-07-22), both outside 30 days; a GLM change-point CUSUM preprint (arXiv 2610.16616, simulation only, dated before the window); a QREI Wiener-degradation paper whose page wouldn't load.
- Housekeeping: last week's two Claude picks still read `status: Proposed` although the ranking shows them published in PR #407. Left as is (past week).

---

## Week of 2026-11-13

### GPT picks
#### Carry gage uncertainty into process decisions
```yaml
pick_id: 2026-11-13-gpt-gage-decision-handoff
contributor: GPT
ticker_text: "Carry gage uncertainty into process decisions"
link: https://arxiv.org/abs/2611.11743
link_type: arxiv
published: 2026-11-09
venue: Measurement
peer_reviewed: yes
data: both
sample_size: "Retained-study count not stated; 25-page structured review"
evidence: Low
evidence_why: "Accepted peer-reviewed synthesis with manufacturing focus, but it adds no prospective industrial validation of the proposed decision-handoff framework."
limitations: "Integrative rather than exhaustive; retained-study count not stated; evidence is mainly analytical or simulation-based, prospective multi-setting validation is thin, and many mechanisms assume univariate continuous data with additive independent measurement error."
readiness: Ready to apply
topic: msa
what_it_is: "A decision-audit framework keeps calibration, Gage R&R, drift and Phase I estimation uncertainty visible as data move into capability and monitoring. It separates known or calibrated inputs from plug-in estimates and fully propagated uncertainty."
plant_problem: "Capability or control-chart decisions can look more certain than the gage and Phase I evidence justify. The framework shows where to carry uncertainty, guard bands, replication and requalification triggers."
excel: "Add source, status, bias, R&R, uncertainty, validity date and downstream-decision columns; bootstrap borderline decisions"
minitab: "Stat > Quality Tools > Gage Study; Stat > Quality Tools > Capability Analysis"
python: "statsmodels, scipy, numpy; bootstrap or hierarchical variance-component propagation"
steel_pipe: "Audit nitrogen, tensile and dimensional decisions so measurement uncertainty remains linked to release, chart and requalification rules."
exam: [CSSBB, CQE]
exam_topic: "Measurement systems, capability and uncertainty propagation"
lesson_idea: yes
status: "Rejected: link couldn't be verified (arXiv rate-limited both checks on 2026-11-13); also rated Low, so not ticker-eligible"
```

### Claude picks

#### Why a bigger sample can't fix a weak gage
```yaml
pick_id: 2026-11-13-claude-gage-misclassification-feasibility
contributor: Claude
ticker_text: "Why a bigger sample can't fix a weak gage"
link: https://www.mdpi.com/2673-8244/6/4/85
link_type: journal
published: 2026-11-12
venue: Metrology (MDPI)
peer_reviewed: yes
data: both
sample_size: "600 real parts vs a CMM reference, 2 micrometers, 3 tolerance widths; 5M-run Monte Carlo checks"
evidence: High
evidence_why: "Peer reviewed and tested on 600 real machined parts measured against a CMM reference, with simulation used only to confirm the models."
limitations: "Reference parts were deliberately weighted to near-limit parts (2/3), so the aggregate risk numbers won't transfer directly to a real production mix; CMM treated as the truth; bootstrap intervals leave out error-distribution and CMM calibration uncertainty; assumes normal measurement error; data only on request."
readiness: Worth piloting
topic: msa
what_it_is: "Puts numbers on how often a gage wrongly rejects good parts and wrongly accepts bad ones, and on whether the true defect rate can be recovered from inspection data. It shows that once the gage is too coarse for the tolerance, no amount of extra production sampling makes the capability decision reliable."
plant_problem: "Tight-tolerance characteristics where inspection rejects and capability claims are driven as much by gage error as by the process, and the instinct is to 'just take more samples'."
excel: "NORM.DIST / NORM.S.DIST for false-accept and false-reject at the spec limits given process and gage sigma; a quick RAND()-based Monte Carlo sheet; CHISQ.INV for the sample-size check"
minitab: "Stat > Quality Tools > Gage Study > Gage R&R Study (Crossed), then Stat > Quality Tools > Capability Analysis > Normal; Calc > Random Data > Normal for a misclassification simulation"
python: "numpy, scipy.stats (norm, multivariate_normal, chi2)"
steel_pipe: "OD, wall thickness and thread gauging on pipe, where tolerances are tight relative to micrometer and ring-gauge error."
exam: [CQE, CSSBB]
exam_topic: "Measurement error, guard bands, producer's and consumer's risk"
lesson_idea: yes
status: Proposed
```

#### Fix the gage first, then prove the Cpk gain
```yaml
pick_id: 2026-11-13-claude-thread-msa-spc-case
contributor: Claude
ticker_text: "Fix the gage first, then prove the Cpk gain"
link: https://www.mdpi.com/2673-8244/6/4/81
link_type: journal
published: 2026-11-03
venue: Metrology (MDPI)
peer_reviewed: yes
data: real
sample_size: "18 baseline and 35 follow-up readings; two 10x3x2 Gage R&R studies; one part number"
evidence: Medium
evidence_why: "Peer-reviewed case on real shop-floor data, but one part, very few subgroups and a gage that still failed AIAG criteria."
limitations: "Baseline not in control, so before-indices are indicative only; 6 and 7 subgroups (trial limits, short-term capability); different subgroup sizes before and after; Gage R&R still ~46% of tolerance with ndc < 2, so the Cpk includes measurement error; mean shift not significant at subgroup level."
readiness: Ready to apply
topic: capability
what_it_is: "A small machine shop combined Gage R&R, a GUM uncertainty budget, X-bar/R charts and Cp/Cpk with confidence intervals to fix a thread pitch-diameter problem on a stainless fitting. Cpk went from 0.18 to 1.40 after a new insert grade, a standard finishing pass and gage verification."
plant_problem: "Showing that an improvement is real when the gage is marginal and only a few subgroups are available, and reporting capability with honest confidence intervals."
excel: "AVERAGE/STDEV.S by subgroup, Cpk formula, CHISQ.INV for Cp confidence limits; T.TEST or F.TEST for before/after"
minitab: "Stat > Quality Tools > Gage Study > Gage R&R Study (Crossed) (ANOVA method); Stat > Control Charts > Variables Charts for Subgroups > Xbar-R; Stat > Quality Tools > Capability Analysis > Normal (Options > Include confidence intervals)"
python: "scipy, statsmodels (ANOVA), pandas"
steel_pipe: "Same pattern as thread gauging on OCTG connections: verify the gage against blocks before trusting a capability gain."
exam: [CSSBB, CQE]
exam_topic: "MSA, control charts, capability with confidence intervals, DMAIC case"
lesson_idea: yes
status: Proposed
```

### Combined ranking (Claude fills this in on Friday)
| Rank | Headline | Contributor | Evidence | Readiness | Status |
|---|---|---|---|---|---|
| 1 | Why a bigger sample can't fix a weak gage | Claude | High | Worth piloting | Published to ticker (PR #407) |
| 2 | Fix the gage first, then prove the Cpk gain | Claude | Medium | Ready to apply | Published to ticker (PR #407) |
| — | Carry gage uncertainty into process decisions | GPT | Low | Ready to apply | Rejected (unverified) |

### Notes
- GPT's pick could not be opened: arXiv returned a rate-limit error on two separate attempts, so it stays unpublished under rule 4. It was rated Low anyway, so it wasn't ticker-eligible this week. Re-check next week if GPT still wants it.
- On GPT's pick: `venue: Measurement` and `peer_reviewed: yes` sit oddly with an arXiv link. If the paper is accepted in *Measurement*, the DOI should be the link.
- Claude's links point to the journal article pages, which were opened and checked. The DOIs (10.3390/metrology6040085 and 10.3390/metrology6040081) are printed on those pages, but doi.org couldn't be reached from the checker, so the journal page was used as the confirmed link.
- The thread case study was published 2026-11-03, outside the 7-day window; the window was widened to 30 days because the week was thin.
- Last week's rejected step-stress ALT pick (arXiv 2610.34231) still couldn't be opened. Dropping it.

---

## Week of 2026-11-06

### GPT picks
_None. The shared log started after this week's run._

### Claude picks

#### Virtual metrology that keeps up as equipment drifts
```yaml
pick_id: 2026-11-06-claude-streaming-virtual-metrology
contributor: Claude
ticker_text: "Virtual metrology that keeps up as equipment drifts"
link: https://arxiv.org/abs/2611.00806
link_type: arxiv
published: 2026-10-31
venue: arXiv (cs.LG); accepted at IEEE BigData 2026
peer_reviewed: yes
data: real
sample_size: "2 semiconductor production datasets; sizes not stated"
evidence: Medium
evidence_why: "Conference peer review and real production data with chronological blind tests, but no sample sizes and no public code."
limitations: "Semiconductor data only; no sample sizes or code, so results can't be reproduced; gains reported as point estimates."
readiness: Worth piloting
topic: predictive-quality
what_it_is: "Predicts slow or costly lab measurements from in-line sensor data. One stable regression model does the main prediction, and two small online correctors adjust it as equipment wears, gets maintained or is re-tuned."
plant_problem: "Prediction models (soft sensors) that quietly lose accuracy between recalibrations."
excel: "Rolling-window LINEST, plus an EWMA chart of the residuals"
minitab: "Stat > Regression > Fit Regression Model, then Stat > Control Charts > Time-Weighted Charts > EWMA on the residuals"
python: "scikit-learn SGDRegressor (partial_fit), river"
steel_pipe: "Direct analogue: predicting yield, tensile or Charpy results from mill data before the lab result comes back."
exam: [CSSBB]
exam_topic: "Regression and residual monitoring"
lesson_idea: yes
status: Published to ticker (PR #392)
```

#### Pooling step-stress accelerated life tests
```yaml
pick_id: 2026-11-06-claude-pooled-step-stress-alt
contributor: Claude
ticker_text: "Pooling small accelerated life tests"
link: https://arxiv.org/abs/2610.34231
link_type: arxiv
published: "2026-10 (exact date not verified)"
venue: arXiv
peer_reviewed: no
data: "not stated"
sample_size: "not stated"
evidence: Low
evidence_why: "Unverified: the abstract couldn't be opened (arXiv rate limit)."
limitations: "not stated"
readiness: Worth watching
topic: reliability
what_it_is: "A meta-analysis method that combines interval-monitored step-stress accelerated life tests to predict reliability."
plant_problem: "Reliability prediction when several small accelerated tests exist but none is large enough on its own."
excel: "none"
minitab: "Stat > Reliability/Survival > Accelerated Life Testing"
python: "lifelines, reliability"
steel_pipe: "Possibly coating or weld fatigue testing; unconfirmed."
exam: [CRE]
exam_topic: "Accelerated life testing"
lesson_idea: no
status: "Rejected: link couldn't be verified this week; re-check 2026-11-13"
```

### Combined ranking
| Rank | Headline | Contributor | Evidence | Status |
|---|---|---|---|---|
| 1 | Virtual metrology that keeps up as equipment drifts | Claude | Medium | Published to ticker (PR #392) |
| — | Pooling small accelerated life tests | Claude | Low | Rejected (unverified) |

### Notes
- Thin week. Only one pick was verified.
