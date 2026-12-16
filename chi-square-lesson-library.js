(function () {
  'use strict';

  const LESSONS = [
    {
      marker: 'data-engineering-data-science-analysis-protocol',
      sectionId: 'ai-for-work',
      path: '/lessons/ai-for-work/engineering-data-science-analysis-protocol',
      topic: 'ai-for-work',
      level: 'advanced',
      interactive: 'true',
      search: 'engineering data science analysis protocol ai for work artificial intelligence prompts data quality model validation engineering analytics decision support reproducibility confounding grouped validation advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>90 min</span><span>AI for Work</span>',
      title: 'Engineering Data Science Analysis Protocol',
      description: 'Apply a gated, AI-assisted workflow from decision framing and data quality through model validation, engineering interpretation, and reproducible delivery.'
    },
    {
      marker: 'data-introduction-to-analytics',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/introduction-to-analytics',
      topic: 'data-analytics',
      level: 'beginner',
      interactive: 'true',
      search: 'introduction to analytics data analytics data analysis data science data mining descriptive diagnostic predictive prescriptive D2P3 analytics lifecycle data cleaning patterns trends seasonality correlation clustering anomalies associations business intelligence beginner interactive wall posters',
      meta: '<span>Beginner</span><span>Interactive</span><span>32 min</span><span>4 downloadable posters</span>',
      title: 'Introduction to Analytics',
      description: 'See how analytics turns raw data into decisions through visual models, an editable factory example, four downloadable wall posters, and an interactive pattern explorer.'
    },
    {
      marker: 'data-statistical-transformations',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/statistical-transformations',
      topic: 'data-analytics',
      level: 'beginner',
      interactive: 'true',
      search: 'statistical transformations log logarithm square root reciprocal scaling centering z-score min-max logarithmic axis arithmetic geometric harmonic mean excel minitab data analytics beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>60 min</span><span>Excel + Minitab</span>',
      title: 'Statistical Transformations',
      description: 'Explore log, square-root, reciprocal, and scaling transformations with interactive real-world charts and practical decision guidance.'
    },
    {
      marker: 'data-hierarchical-data-analysis-steel-charpy',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/hierarchical-data-analysis-steel-charpy',
      topic: 'data-analytics',
      level: 'advanced',
      interactive: 'true',
      search: 'hierarchical data analysis mixed effects multilevel model nested crossed levels predictors charpy steel pseudoreplication cluster bootstrap gee robust covariance excel minitab python r advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>75 min</span><span>Excel + Minitab + Python + R</span>',
      title: 'Hierarchical Data Analysis for Steel Charpy',
      description: 'Build a defensible model for nested or crossed engineering data with a flexible scenario configurator, method ranking, diagnostics, software playbooks, and practice data.'
    },
    {
      marker: 'data-after-the-model',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/after-the-model',
      topic: 'data-analytics',
      level: 'advanced',
      interactive: 'true',
      search: 'after the model prediction confidence interval prediction interval response optimization desirability solver robust design taguchi monte carlo capability cpk confirmation runs spc drift monitoring dmaic minitab predict excel data analytics advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>55 min</span><span>Minitab + Excel + Python</span>',
      title: 'After the Model \u2014 Prediction, Optimization & Beyond',
      description: 'Turn a fitted model into decisions: predict with the right interval, optimize and robustify settings, simulate capability, confirm against reality, and monitor for drift.'
    },
    {
      marker: 'data-model-tuning-and-evaluation',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/model-tuning-and-evaluation',
      topic: 'data-analytics',
      level: 'intermediate',
      interactive: 'true',
      search: 'model tuning evaluation overfitting underfitting cross validation holdout bias variance hyperparameter regularization grid search regression metrics mae mse rmse r2 classification precision recall f1 roc auc confusion matrix clustering silhouette quantile pinball regression diagnostics residuals normality durbin watson condition number multicollinearity vif groupkfold conditional mean data analytics intermediate interactive posters',
      meta: '<span>Intermediate</span><span>Interactive</span><span>45 min</span><span>4 downloadable posters</span>',
      title: 'Model Tuning & Evaluation',
      description: 'Judge whether a model is actually good: what it predicts, honest validation and tuning, the right metric for the problem, and how to read regression diagnostics \u2014 with interactive widgets and four downloadable posters.'
    },
    {
      marker: 'data-dealing-with-outliers',
      sectionId: 'data-analytics',
      path: '/lessons/data-analytics/dealing-with-outliers',
      topic: 'data-analytics',
      level: 'intermediate',
      interactive: 'true',
      search: 'dealing with outliers outlier detection z-score modified z-score median absolute deviation mad iqr tukey fences grubbs test boxplot masking swamping winsorizing trimming influential point special cause variation steel mining data analytics intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>45 min</span><span>Excel + Minitab</span>',
      title: 'Dealing with Outliers: A Steel & Mining Detective\u2019s Guide',
      description: 'Hunt down rogue data points with Z-scores, Modified Z-scores, Tukey fences, and Grubbs\u2019 test using a live steel-mill and mine-site investigation lab with switchable chart views.'
    },
    {
      marker: 'data-mean-median-mode-and-spread',
      sectionId: 'statistics',
      path: '/lessons/statistics/mean-median-mode-and-spread',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'mean median mode central tendency dispersion spread range standard deviation variance interquartile range iqr coefficient of variation skewness box plot outlier descriptive statistics excel minitab statistics beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>30 min</span><span>Excel + Minitab</span>',
      title: 'Introduction to Mean, Median, Mode, and Spread',
      description: 'Find the center and the spread of any dataset, explained step by step: mean, median, mode, range, IQR, standard deviation and CV.'
    },
    {
      marker: 'data-which-average-throughput-report',
      sectionId: 'statistics',
      path: '/lessons/statistics/which-average-belongs-in-a-throughput-report',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'which average throughput report harmonic mean arithmetic mean weighted mean geometric mean units per hour average rate production rate cycle time harmean sumproduct excel minitab statistics beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>20 min</span><span>Excel + Minitab</span>',
      title: 'Which Average Belongs in a Throughput Report?',
      description: 'Two stations, three run plans, three different averages. Write units over hours first, then pick the arithmetic, weighted or harmonic mean.'
    },
    {
      marker: 'data-the-lean-a-field-guide-to-bias',
      sectionId: 'statistics',
      path: '/lessons/statistics/the-lean-a-field-guide-to-bias',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'statistical bias cognitive bias systemic bias survivorship selection sampling measurement nonresponse attrition model selection confirmation clustering illusion gambler fallacy gauge linearity bessel correction excel minitab quality engineering',
      meta: '<span>Beginner</span><span>Interactive</span><span>65 min</span><span>3 printable posters</span>',
      title: 'The Lean: A Field Guide to Bias',
      description: 'Explore systematic, cognitive and systemic bias through 83 examples, interactive simulations, a quiz and three printable posters.'
    },
    {
      marker: 'data-probability-basics-the-language-of-chance',
      sectionId: 'statistics',
      path: '/lessons/statistics/probability-basics-the-language-of-chance',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'probability basics sample space addition rule multiplication rule independence complement rule conditional probability dice marbles spinner venn diagram probability tree cssbb cqe beginner statistics interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>40 min</span><span>Excel + Minitab</span>',
      title: 'Probability Basics: The Language of Chance',
      description: 'Build real intuition for probability from zero with a live dice grid, a marble-draw simulator, a spinning wheel, a clickable Venn diagram, and a probability tree \u2014 then connect it all to Excel, Minitab, and the ASQ exams.'
    },
    {
      marker: 'data-probability-distributions-for-lean-six-sigma',
      sectionId: 'statistics',
      path: '/lessons/statistics/probability-distributions-for-lean-six-sigma',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'probability distributions distribution zoo normal uniform exponential weibull lognormal bivariate binomial poisson hypergeometric z student t chi square f excel minitab cssbb cqe beginner statistics interactive poster',
      meta: '<span>Beginner</span><span>Interactive</span><span>60 min</span><span>Excel + Minitab</span>',
      title: 'Probability Distributions for Lean Six Sigma',
      description: 'Meet the 13 probability distributions Lean Six Sigma uses, learn when each one fits, and find the answer in Excel or Minitab.'
    },
    {
      marker: 'data-anova-analysis-one-stop-shop',
      sectionId: 'statistics',
      path: '/lessons/statistics/anova-analysis-one-stop-shop',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'anova analysis of variance one way two way factorial welch repeated measures ancova manova mancova interaction f statistic p value effect size tukey post hoc excel analysis toolpak minitab statistics',
      meta: '<span>Intermediate</span><span>Interactive</span><span>90–110 min</span><span>Excel + Minitab</span>',
      title: 'ANOVA Analysis: One-Stop Masterclass',
      description: 'Select, calculate, diagnose and interpret one-way, factorial, repeated-measures, ANCOVA, MANOVA and MANCOVA—with Excel and Minitab guidance.'
    },
    {
      marker: 'data-chi-square-goodness-of-fit',
      sectionId: 'statistics',
      path: '/lessons/statistics/chi-square-goodness-of-fit-test',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'chi square goodness of fit test observed expected counts probabilities degrees of freedom p value calculator distribution graph worked example quiz statistics',
      meta: '<span>Intermediate</span><span>Interactive</span>',
      title: 'Chi-Square Goodness-of-Fit Test',
      description: 'Test whether observed category counts fit an expected distribution using a live calculator, graph, worked example, and quiz.'
    },
    {
      marker: 'data-permutations-combinations',
      sectionId: 'statistics',
      path: '/lessons/statistics/permutations-and-combinations',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'permutations combinations counting methods factorial npr ncr order replacement repetition probability statistics beginner interactive excel minitab',
      meta: '<span>Beginner</span><span>Interactive</span><span>25 min</span><span>Excel + Minitab</span>',
      title: 'Permutations & Combinations',
      description: 'Master order, replacement, and repetition with live counting visuals, worked examples, decision rules, Excel and Minitab implementation, and interactive practice.'
    },
    {
      marker: 'data-normal-distribution',
      sectionId: 'statistics',
      path: '/lessons/statistics/the-normal-distribution-meet-the-bell-curve',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'normal distribution bell curve gaussian empirical rule 68 95 99.7 z score standard deviation probability percentile statistics basics beginner interactive calculator',
      meta: '<span>Beginner</span><span>Interactive</span><span>15 min</span>',
      title: 'The Normal Distribution: Meet the Bell Curve',
      description: 'Master the bell curve, the 68-95-99.7 rule, and z-scores with interactive graphs, a live calculator, worked examples, and a quiz.'
    },
    {
      marker: 'data-resampling-in-minitab',
      sectionId: 'statistics',
      path: '/lessons/statistics/resampling-in-minitab',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'resampling bootstrap randomization test permutation test confidence interval p value minitab excel simulation statistics beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>90 min</span><span>Minitab + Excel</span>',
      title: 'Resampling in Minitab',
      description: 'Learn bootstrap confidence intervals and randomization tests through five guided Minitab labs, editable datasets, live simulations, and coached interpretation.'
    },
    {
      marker: 'data-chebyshev-empirical-rule',
      sectionId: 'statistics',
      path: '/lessons/statistics/chebyshev-inequality-vs-empirical-rule',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'chebyshev inequality theorem empirical rule 68 95 99.7 distribution bounds mean standard deviation normal non-normal probability statistics beginner interactive calculator',
      meta: '<span>Beginner</span><span>Interactive</span><span>22 min</span>',
      title: 'Chebyshev vs. the Empirical Rule',
      description: 'Compare guaranteed and normal-distribution coverage with live overlaid curves, distribution shapes, bounds, and practice challenges.'
    },
    {
      marker: 'data-pearson-spearman-kendall-correlation',
      sectionId: 'statistics',
      path: '/lessons/statistics/pearson-spearman-kendall-correlation-coefficients',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'pearson correlation spearman rank correlation kendall tau correlation coefficient concordant discordant pairs monotonic relationship linear relationship nonparametric correlation correlation vs causation outliers ranks excel minitab statistics intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>~50 min</span><span>Excel + Minitab</span>',
      title: 'Pearson, Spearman & Kendall Correlation',
      description: 'Compare linear, monotonic, and rank-based association with a live relationship explorer, a concordant/discordant pairs demo, a paste-your-own-data calculator, and Excel + Minitab guidance.'
    },
    {
      marker: 'data-variance-covariance-correlation-cv',
      sectionId: 'statistics',
      path: '/lessons/statistics/variance-covariance-correlation-and-coefficient-of-variation',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'variance standard deviation coefficient of variation covariance correlation coefficient of range quartile coefficient of dispersion coefficient of mean deviation relative standard deviation measures of dispersion excel minitab statistics intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>60 min</span><span>Excel + Minitab</span>',
      title: 'Variance, Covariance, Correlation & CV',
      description: 'Build intuition for variance, standard deviation, coefficient of variation and its cousins, covariance, and correlation with live interactive widgets, a fully worked dataset comparison, and Excel + Minitab guidance.'
    },
    {
      marker: 'data-confidence-prediction-tolerance-intervals',
      sectionId: 'statistics',
      path: '/lessons/statistics/confidence-prediction-tolerance-intervals',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'confidence interval prediction interval tolerance interval ci pi ti statistical intervals tolerance factor k2 coverage sample size standard error t distribution howe approximation confidence.t t.inv.2t chisq.inv minitab tolerance intervals excel cssbb cqe statistics beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>45 min</span><span>Excel + Minitab</span>',
      title: 'Confidence vs Prediction vs Tolerance Intervals',
      description: 'See how CI, PI and TI differ with live sliders, a width-vs-sample-size chart, a coverage simulator, every formula, and Excel and Minitab steps.'
    },
    {
      marker: 'data-multivariate-statistical-process-control',
      sectionId: 'statistics',
      path: '/lessons/statistics/multivariate-statistical-process-control',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'multivariate spc multivariate statistical process control mspc hotelling t2 t squared generalized variance mewma covariance matrix minitab control charts',
      meta: '<span>Intermediate</span><span>Interactive</span><span>180 min</span><span>Minitab</span>',
      title: 'Multivariate SPC: Hotelling\'s T², Generalized Variance and MEWMA',
      description: 'Learn to detect joint mean and dispersion shifts with Hotelling’s T², generalized variance and MEWMA, then reproduce five saved Minitab plots.'
    },
    {
      marker: 'data-beyond-the-bell',
      sectionId: 'statistics',
      path: '/lessons/statistics/beyond-the-bell-the-normal-distribution-and-its-relatives',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'beyond the bell normal related distributions central limit theorem clt weibull lognormal student t binomial poisson exponential chi square standard error sampling distribution reliability density pdf cdf intermediate interactive simulator',
      meta: '<span>Intermediate</span><span>Interactive</span><span>20 min</span>',
      title: 'Beyond the Bell: The Normal Distribution and Its Relatives',
      description: 'See how the normal connects to the Weibull, lognormal, t, binomial and more — with a live Central Limit Theorem simulator.'
    },
    {
      marker: 'data-minitab-best-predictive-regression-model',
      sectionId: 'statistics',
      path: '/lessons/minitab-best-predictive-regression-model',
      topic: 'statistics',
      level: 'advanced',
      interactive: 'true',
      search: 'minitab best predictive regression model model selection polynomial regression interactions squares cubic hierarchy forward selection cross validation grouped folds validation r squared rmse mad vif residuals MARS discover best model automated machine learning statistics advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>30–40 min</span><span>Minitab</span>',
      title: 'Finding the Best Predictive Regression Model in Minitab',
      description: 'Build, validate, challenge, and select an interpretable predictive model using polynomial regression, grouped cross-validation, MARS, and automated model comparison.'
    },
    {
      marker: 'data-choosing-right-regression-analysis-minitab',
      sectionId: 'statistics',
      path: '/lessons/statistics/choosing-the-right-regression-analysis-in-minitab',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'choosing right regression analysis minitab fitted line plot fit regression model stepwise forward selection backward elimination forward information criteria validation best subsets nonlinear regression interactions hierarchy polynomial intermediate statistics',
      meta: '<span>Intermediate</span><span>Interactive</span><span>60 min</span><span>Minitab</span>',
      title: 'Choosing the Right Regression Analysis in Minitab',
      description: 'Choose among fitted line plots, multiple regression, stepwise methods, Best Subsets, validation, interactions, polynomial models, and nonlinear regression.'
    },
    {
      marker: 'data-choosing-a-transformation-to-linearize-data',
      sectionId: 'statistics',
      path: '/lessons/statistics/choosing-a-transformation-to-linearize-data',
      topic: 'statistics',
      level: 'intermediate',
      interactive: 'true',
      search: 'choosing transformation linearize data curved scatter plot ladder of powers tukey bulge rule box-cox box-tidwell log transformation log-log semi-log square root reciprocal logit yeo-johnson residual plot curvature spread variance stabilizing back-transformation smearing retransformation bias nonlinear regression minitab excel python intermediate statistics',
      meta: '<span>Intermediate</span><span>Interactive</span><span>75 min</span><span>Excel + Minitab + Python</span>',
      title: 'Choosing a Transformation to Linearize Data',
      description: 'Straighten a curved scatter plot with the right transformation: bulge rule, Box-Cox, Box-Tidwell, residual checks, back-transforms and when to stop.'
    },
    {
      marker: 'data-minitab-symmetry-variability-multi-vari',
      sectionId: 'power-bi-excel-sql',
      path: '/lessons/power-bi-excel-sql/introduction-to-symmetry-variability-and-multi-vari-charts-in-minitab',
      topic: 'power-bi-excel-sql',
      level: 'beginner',
      interactive: 'true',
      search: 'minitab symmetry plot variability chart multi-vari multi vari chart skewness median spread range standard deviation cell factors line shift interaction wall thickness downtime excel public beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>75 min</span><span>Minitab</span>',
      title: 'Introduction to Symmetry Plot, Variability Chart and Multi-Vari Chart in Minitab',
      description: 'Build and interpret three Minitab quality charts with guided practice, step-by-step instructions, original Minitab output, and downloadable pipe-manufacturing data.'
    },
    {
      marker: 'data-minitab-control-chart-master-guide',
      sectionId: 'power-bi-excel-sql',
      path: '/lessons/power-bi-excel-sql/minitab-control-chart-selection-analysis',
      topic: 'power-bi-excel-sql',
      level: 'intermediate',
      interactive: 'true',
      search: 'minitab control chart master guide control charts spc chart selection xbar r xbar s i mr i-mr-r-s between within p np c u laney ewma cusum zone rare event g t multivariate power bi excel sql intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>55 min</span><span>Minitab</span>',
      title: 'Minitab Control Chart Master Guide',
      description: 'Choose the right control chart, prepare your worksheet, navigate Minitab, and interpret special-cause signals with confidence.'
    },
    {
      marker: 'data-excel-cube-functions',
      sectionId: 'power-bi-excel-sql',
      path: '/lessons/power-bi-excel-sql/excel-cube-functions',
      topic: 'power-bi-excel-sql',
      level: 'beginner',
      interactive: 'true',
      search: 'excel cube functions cubevalue cubemember cubeset cubesetcount cuberankedmember cubememberproperty cubekpimember data model power pivot dax measures mdx olap member expression top n slicer kpi convert to formulas thisworkbookdatamodel public beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>90 min</span><span>Excel</span>',
      title: 'Excel CUBE Functions: Beginner to Advanced',
      description: 'Master all seven Excel CUBE functions, from your first CUBEVALUE to dynamic Top N reports, slicer-driven formulas, MDX sets and KPIs, with live builders and practice data.'
    },
    {
      marker: 'data-excel-statistical-functions-map',
      sectionId: 'power-bi-excel-sql',
      path: '/lessons/power-bi-excel-sql/excel-statistical-functions-map',
      topic: 'power-bi-excel-sql',
      level: 'intermediate',
      interactive: 'true',
      search: 'excel statistical functions map hypothesis testing in excel function finder descriptive statistics probability distributions confidence interval t.test t.dist t.inv norm.dist z.test f.test chisq.test correl linest forecast.ets quartile.exc analysis toolpak goal seek data table scenario manager solver legacy functions tinv python in excel minitab cssbb cqe public intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>90 min</span><span>Excel + Minitab</span>',
      title: 'Excel Statistical Functions: The Complete Map',
      description: 'Every Excel statistical and hypothesis-testing function on one goal-based map, with a function finder, worked examples, Minitab paths and exam tips.'
    },
    {
      marker: 'data-dmaic-in-10-minutes',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/dmaic-in-10-minutes',
      topic: 'lean-six-sigma',
      level: 'beginner',
      interactive: 'true',
      search: 'dmaic define measure analyze improve control lean six sigma six sigma project roadmap phases tollgate project charter sipoc gage r&r root cause pilot control plan green belt beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>10 min</span><span>DMAIC</span>',
      title: 'DMAIC in 10 Minutes',
      description: 'Understand the five phases of a structured Lean Six Sigma improvement project: what each phase asks, its main tools, and what it delivers.'
    },
    {
      marker: 'data-process-capability',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/process-capability-cp-and-cpk',
      topic: 'lean-six-sigma',
      level: 'beginner',
      interactive: 'true',
      search: 'process capability cp cpk capability index specification limits usl lsl voice of customer voice of process six sigma capability analysis 1.33 ppk pp minitab excel lean six sigma beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>15 min</span>',
      title: 'Process Capability: Will Your Process Meet the Spec?',
      description: 'Learn Cp and Cpk with a live capability explorer: specs, spread, centering, the 1.33 benchmark, and Excel & Minitab how-tos.'
    },
    {
      marker: 'data-dmaic-formula-encyclopedia',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/dmaic-formula-encyclopedia',
      topic: 'lean-six-sigma',
      level: 'advanced',
      interactive: 'false',
      search: 'dmaic formula encyclopedia equations calculations lean six sigma pre-dmaic define measure analyze improve control process capability sigma level dpmo dpu dpo yield control limits hypothesis tests descriptive statistics probability reliability msa gage r&r spc doe regression asq cssbb cqe cmbb advanced reference',
      meta: '<span>Advanced</span><span>Reference</span><span>30 min</span><span>ASQ CSSBB + CQE</span>',
      title: 'DMAIC Formula Encyclopedia',
      description: 'Find essential formulas across Define, Measure, Analyze, Improve, and Control, with definitions and practical guidance on when to use each.'
    },
    {
      marker: 'data-littles-law-interactive-flow-lab',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/littles-law-interactive-flow-lab',
      topic: 'lean-six-sigma',
      level: 'intermediate',
      interactive: 'true',
      search: 'little’s law littles law work in process wip throughput flow time cycle time lead time queueing theory m/m/1 lean kanban intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>20 min</span><span>Lean + Queueing</span>',
      title: 'Little’s Law',
      description: 'Watch work move through a live system, connect WIP to flow time, and explore Little’s Law in Lean and queueing theory.'
    },
    {
      marker: 'data-overall-equipment-effectiveness',
      sectionId: 'lean-six-sigma',
      path: '/lessons/overall-equipment-effectiveness-oee',
      topic: 'lean-six-sigma',
      level: 'intermediate',
      interactive: 'true',
      search: 'oee overall equipment effectiveness availability performance quality eight losses six big losses tpm total productive maintenance small stops minor stoppages setup adjustment reduced speed ideal cycle time run time planned production time teep downtime threshold logged lost excel minitab pareto lean six sigma asq cssbb cqe interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>28 min</span>',
      title: 'Overall Equipment Effectiveness (OEE) and the Eight Losses',
      description: 'Six live interactives: calculate OEE three ways, map all eight TPM losses, and settle why small stops are a performance loss while setup is an availability loss.'
    },
    {
      marker: 'data-introduction-doe',
      sectionId: 'lean-six-sigma',
      path: '/lessons/introduction-to-design-of-experiment-doe',
      topic: 'lean-six-sigma',
      level: 'intermediate',
      interactive: 'true',
      search: 'doe design of experiment design of experiments factorial design two factor two level three factor two level 2x2 2 cubed main effects interaction effects cube minitab excel lean six sigma interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>30 min</span>',
      title: 'Introduction to Design of Experiment (DOE)',
      description: 'DOE, Design of Experiment'
    },
    {
      marker: 'data-interaction-effects-in-minitab',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/interaction-effects-in-minitab',
      topic: 'lean-six-sigma',
      level: 'intermediate',
      interactive: 'true',
      search: 'interaction effect interaction plot two way interaction a*b factorial doe 2x2 design main effects simple effects coded coefficient general linear model regression interaction term centering predictors vif multicollinearity collinearity association vs interaction correlation multi-vari chart treenet charpy minitab excel lean six sigma intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>60 min</span><span>Excel + Minitab</span>',
      title: 'Interaction Effects in Minitab',
      description: 'Find, test and interpret two-factor interactions in Minitab, calculate effects by hand, fix VIF with centering, and tell interaction apart from association.'
    },
    {
      marker: 'data-short-run-spc-control-charts',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/short-run-spc-control-charts',
      topic: 'lean-six-sigma',
      level: 'intermediate',
      interactive: 'true',
      search: 'short run spc short-run control charts high mix low volume x nominal x target dnom z mr z-mr z w standardized p np c u chart selection product family steel mill minitab excel lean six sigma intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>50 min</span><span>Excel + Minitab</span>',
      title: 'Short-Run SPC: Control Charts for High-Mix, Low-Volume Processes',
      description: 'Select, calculate, and interpret short-run SPC charts using a clickable decision flowchart, product-family checks, and steel-mill examples.'
    },
    {
      marker: 'data-signal-or-noise-arl-nelson-rules',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/signal-or-noise-arl-nelson-rules-control-limit-design',
      topic: 'lean-six-sigma',
      level: 'advanced',
      interactive: 'true',
      search: 'average run length arl nelson rules nelson tests western electric rules control limits 2 sigma vs 3 sigma cusum shewhart chart spc statistical process control type i error type ii error zone tests lean six sigma advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>65 min</span><span>Excel + Minitab</span>',
      title: 'Signal or Noise: ARL, Nelson Rules & Control Limits',
      description: 'Derive ARL from first principles, work through all eight Nelson tests, run a live 2σ vs 3σ simulation, and race CUSUM against Shewhart on identical data.'
    },
    {
      marker: 'data-the-flow-a-field-guide-to-lean',
      sectionId: 'lean-six-sigma',
      path: '/lessons/lean-six-sigma/the-flow-a-field-guide-to-lean',
      topic: 'lean-six-sigma',
      level: 'beginner',
      interactive: 'true',
      search: 'lean glossary lean terms lean tools toyota production system tps takt time kanban value stream mapping 5s smed oee tpm jidoka poka yoke andon heijunka hoshin kanri kaizen gemba muda mura muri little law yamazumi japanese lean terms posters lean six sigma beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>90 min</span><span>Posters</span>',
      title: 'The Flow: A Field Guide to Lean',
      description: 'Explore 518 lean terms, from takt and kanban to hoshin kanri, with mill examples, flow simulations, two quizzes and two printable posters.'
    },
    {
      marker: 'data-understanding-dot-notation',
      sectionId: 'statistics',
      path: '/lessons/statistics/understanding-dot-notation',
      topic: 'statistics',
      level: 'beginner',
      interactive: 'true',
      search: 'three-index marginal totals means chi-square independence expected counts dot notation anova doe row total column total grand total summation sum then square square then sum squared total sum of squared observations correction factor raw sum of squares excel sumsq minitab beginner general interactive',
      meta: '<span>Beginner</span><span>General</span><span>35 min</span>',
      title: 'Understanding Dot Notation',
      description: 'Read two- and three-index notation, totals and means, with worked ANOVA and chi-square examples and an eight-question quiz.'
    },
    {
      marker: 'data-introduction-to-calculus-for-quality-and-reliability-engineers',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/introduction-to-calculus-for-quality-and-reliability-engineers',
      topic: 'quality-engineering',
      level: 'beginner',
      interactive: 'true',
      search: 'calculus quality engineering reliability derivatives integration chain product quotient rule hazard mttf formula cheat sheet beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>65 min</span><span>PDF cheat sheet</span>',
      title: 'Introduction to Calculus for Quality and Reliability Engineers',
      description: 'Learn derivatives, integrals and reliability calculations through worked examples, three interactive labs, a 15-question quiz and a downloadable formula cheat sheet.'
    },
    {
      marker: 'data-introduction-to-reliability-and-maintainability',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/introduction-to-reliability-and-maintainability',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: 'reliability maintainability weibull hazard rate cumulative hazard rocof mttf mtbf mttr availability repairable non-repairable right censoring excel minitab quality engineering intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>60 min</span><span>Excel + Minitab</span>',
      title: 'Introduction to Reliability and Maintainability',
      description: 'Explore reliability, maintainability, Weibull behavior, hazard, ROCOF, repair time, and availability through linked live visuals and practical calculations.'
    },
    {
      marker: 'data-cre-formula-encyclopedia',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/cre-formula-encyclopedia',
      topic: 'quality-engineering',
      level: 'advanced',
      interactive: 'true',
      search: 'cre formula encyclopedia reliability availability arrhenius mtbf mttr series parallel hazard weibull binomial exponential oee sample size spare parts quality engineering advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>35 min</span>',
      title: 'Reliability Formula Encyclopedia',
      description: 'Search CRE handbook formulas, numbered and unnumbered, across the five scored sections from fundamentals through lifecycle reliability.'
    },
    {
      marker: 'data-gauge-rr-study',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/gauge-rr-study',
      topic: 'quality-engineering',
      level: 'beginner',
      interactive: 'true',
      search: 'gage r&r gauge r&r measurement system analysis msa repeatability reproducibility bias linearity stability ndc percent study variation percent tolerance crossed nested minitab excel quality engineering beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>75 min</span><span>Minitab + Excel</span>',
      title: 'Gage R&R for Beginners',
      description: 'See repeatability, reproducibility, bias, linearity, and stability change in real time, then design and interpret a defensible Gage R&R study.'
    },
    {
      marker: 'data-cost-of-poor-quality',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/cost-of-poor-quality',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: 'cost of poor quality copq cost of quality coq prevention appraisal failure paf model juran internal failure cost external failure cost quality costs cssbb cqe intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>40 min</span>',
      title: 'Cost of Poor Quality (COPQ)',
      description: 'Learn the Prevention-Appraisal-Failure model, calculate COPQ, and practice classifying quality costs with a dive-the-iceberg interactive.'
    },
    {
      marker: 'data-quality-gurus-crosby-juran-deming',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/quality-gurus-crosby-juran-deming',
      topic: 'quality-engineering',
      level: 'beginner',
      interactive: 'true',
      search: 'quality gurus philip crosby joseph juran w edwards deming four absolutes zero defects price of nonconformance quality trilogy fitness for use pareto pdsa system thinking variation fourteen points quality engineering beginner interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>45 min</span><span>Crosby + Juran + Deming</span>',
      title: 'Quality Gurus: Crosby, Juran, and Deming',
      description: 'Compare Crosby, Juran, and Deming through practical quality decisions, a steel-mill case, interactive practice, and exam-ready distinctions.'
    },
    {
      marker: 'data-essential-quality-tools',
      sectionId: 'quality-engineering',
      path: '/lessons/7-essential-quality-tools',
      topic: 'quality-engineering',
      level: 'beginner',
      interactive: 'true',
      search: '7 essential quality tools seven basic qc tools flowchart process map check sheet stratification pareto fishbone histogram scatter plot control chart quality engineering ASQ CSSBB CQE interactive',
      meta: '<span>Beginner</span><span>Interactive</span><span>30 min</span>',
      title: 'The 7 Essential Quality Tools',
      description: 'Learn when and why to use each QC tool through live simulators, a tool-selection wizard, and a steel tensile-failure investigation.'
    },
    {
      marker: 'data-management-planning-tools',
      sectionId: 'quality-engineering',
      path: '/lessons/7-management-planning-tools',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: '7 management planning tools affinity diagram interrelationship digraph tree diagram prioritization matrix matrix diagram PDPC activity network quality engineering ASQ CQE CSSBB interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>35 min</span>',
      title: 'The 7 Management & Planning Tools',
      description: 'Turn a confirmed cause into an executable plan with affinity grouping, weighted prioritization, RACI ownership, PDPC, and critical-path logic.'
    },
    {
      marker: 'data-top-down-vs-bottom-up-risk-assessment',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/top-down-vs-bottom-up-risk-assessment',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: 'top-down bottom-up risk assessment deductive inductive fault tree analysis fta fmea fmeca hazop guide words bow-tie haccp preliminary hazard analysis pha what-if swift root cause analysis 5 why fishbone hazid hazard identification hazan hazard analysis kletz proactive reactive iso 31000 iec 31010 rpn action priority wall posters quality engineering asq cqe cssbb intermediate interactive',
      meta: '<span>Intermediate</span><span>Interactive</span><span>25 min</span><span>4 wall posters</span>',
      title: 'Top-Down vs. Bottom-Up Risk Assessment',
      description: 'Learn when to dig down from a bad outcome (FTA, RCA) or walk up from each part (FMEA, HACCP), and where HAZOP, HAZID, HAZAN and bow-tie fit on ISO 31000.'
    },
    {
      marker: 'data-complete-quality-toolbox',
      sectionId: 'quality-engineering',
      path: '/lessons/complete-14-quality-tools-project',
      topic: 'quality-engineering',
      level: 'advanced',
      interactive: 'true',
      search: 'complete 14 quality tools project integrated quality engineering root cause corrective action capstone QC tools management planning tools ASQ CSSBB CQE advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>45 min</span>',
      title: 'The Complete Quality Toolbox: All 14 Tools',
      description: 'Run an end-to-end quality investigation from process mapping and root-cause evidence through corrective-action planning and sustainment.'
    },
    {
      marker: 'data-cusum-ewma-control-charts',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/cusum-vs-ewma-control-charts',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: 'cusum ewma cusum vs ewma minitab statistical process control spc small shift detection decision interval reference value lambda time weighted control charts',
      meta: '<span>Intermediate</span><span>Interactive</span><span>75 min</span><span>Minitab + Excel</span>',
      title: 'CUSUM vs. EWMA: Detect the Hidden Shift',
      description: 'Learn time-weighted control charts with real Minitab project outputs, a live simulator and four manufacturing case studies.'
    },
    {
      marker: 'data-rare-event-control-charts',
      sectionId: 'quality-engineering',
      path: '/lessons/quality-engineering/rare-event-control-charts',
      topic: 'quality-engineering',
      level: 'intermediate',
      interactive: 'true',
      search: 'rare event control charts G chart T chart geometric exponential Weibull Benneyan test Minitab reliability statistical process control',
      meta: '<span>Intermediate</span><span>Interactive</span><span>70 min</span><span>Minitab + Excel</span>',
      title: 'Rare Event Control Charts (G & T)',
      description: 'Learn G and T charts from raw event dates, explore geometric and Weibull control limits, and practise interpreting rare-event signals in Minitab.'
    },
    {
      marker: 'data-pmp-formula-encyclopedia',
      sectionId: 'project-management',
      path: '/lessons/project-management/pmp-formula-encyclopedia',
      topic: 'project-management',
      level: 'advanced',
      interactive: 'true',
      search: 'pmp formula encyclopedia earned value cpi spi eac tcpi vac pert beta triangular sigma float free float total float communication channels npv roi irr payback bcr emv expected monetary value pmbok project management advanced interactive',
      meta: '<span>Advanced</span><span>Interactive</span><span>25 min</span>',
      title: 'PMP Formula Encyclopedia',
      description: 'Search the PMP formulas for earned value, forecasts, three-point estimates, float, channels, and project selection. People stays visible with no formula.'
    }
  ];

  function isLessonsPage() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    return path === '/lessons' || path.endsWith('/lessons.html');
  }

  // Count the same static and managed rows shown by the lesson library.
  window.UpskillLessonCounts = function (catalogDocument) {
    const lessons = new Map();
    const subjects = new Set();
    function add(path, sectionId, interactive) {
      const key = new URL(path, window.location.origin).pathname.replace(/\.html$/, '').replace(/\/$/, '');
      lessons.set(key, interactive === 'true');
      subjects.add(sectionId);
    }
    catalogDocument.querySelectorAll('[data-lesson-item]').forEach(function (row) {
      const section = row.closest('.lesson-category');
      if (section) add(row.getAttribute('href'), section.id, row.getAttribute('data-interactive'));
    });
    LESSONS.forEach(function (lesson) {
      if (catalogDocument.getElementById(lesson.sectionId)) add(lesson.path, lesson.sectionId, lesson.interactive);
    });
    return { lessons: Array.from(lessons.values()).filter(Boolean).length, subjects: subjects.size };
  };

  function ensureLessonList(section) {
    let list = section && section.querySelector('.lesson-list');
    if (list) return list;

    const emptyTopic = section && section.querySelector('.empty-topic');
    if (!section || !emptyTopic) return null;

    emptyTopic.remove();
    section.removeAttribute('data-empty-category');
    section.setAttribute('data-category-section', '');
    list = document.createElement('div');
    list.className = 'lesson-list';
    section.appendChild(list);
    return list;
  }

  function updateCounts() {
    document.querySelectorAll('[data-category-section]').forEach(function (section) {
      const total = section.querySelectorAll('[data-lesson-item]').length;
      const categoryCount = section.querySelector('.category-count');
      if (categoryCount) categoryCount.textContent = total + (total === 1 ? ' lesson' : ' lessons');
    });

    const visibleCount = Array.from(document.querySelectorAll('[data-lesson-item]')).filter(function (lesson) {
      return !lesson.hidden;
    }).length;
    const resultsCount = document.getElementById('results-count');
    if (resultsCount) resultsCount.textContent = visibleCount + (visibleCount === 1 ? ' lesson' : ' lessons');
  }

  function announceCatalogReady(managedLessonCount) {
    updateCounts();

    const totalLessonCount = document.querySelectorAll('[data-lesson-item]').length;
    document.documentElement.setAttribute('data-lesson-catalog-ready', 'true');
    document.dispatchEvent(new CustomEvent('upskill:lesson-catalog-ready', {
      detail: {
        managedLessonCount: managedLessonCount,
        totalLessonCount: totalLessonCount
      }
    }));
  }

  function createLessonRow(definition) {
    const row = document.createElement('a');
    row.className = 'lesson-row';
    row.href = definition.path;
    row.setAttribute('data-lesson-item', '');
    row.setAttribute('data-topic', definition.topic);
    row.setAttribute('data-level', definition.level);
    row.setAttribute('data-interactive', definition.interactive);
    row.setAttribute(definition.marker, 'true');
    row.setAttribute('data-search', definition.search);
    row.innerHTML = `
      <div>
        <div class="lesson-meta">${definition.meta}</div>
        <h3>${definition.title}</h3>
        <p>${definition.description}</p>
      </div>
      <span class="lesson-action">Start lesson</span>`;
    return row;
  }

  const FEATURED_CATEGORY_NAMES = {
    'data-analytics': 'Data Analytics',
    'quality-engineering': 'Quality Engineering',
    'lean-six-sigma': 'Lean Six Sigma',
    'statistics': 'Statistics',
    'power-bi-excel-sql': 'Power BI, Excel & SQL',
    'project-management': 'Project Management',
    'business-decision-making': 'Business Decision-Making',
    'ai-for-work': 'AI for Work'
  };

  function titleCaseWord(value) {
    return String(value || '').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  // Pick a random lesson to feature on each visit / refresh (was a static "ANOVA in Plain English").
  function featureRandomLesson() {
    const section = document.getElementById('featured-section');
    const heading = document.getElementById('featured-heading');
    if (!section || !heading || !Array.isArray(LESSONS) || !LESSONS.length) return;
    const card = section.querySelector('.featured-lesson');
    if (!card) return;

    const pick = LESSONS[Math.floor(Math.random() * LESSONS.length)];
    if (!pick || !pick.title || !pick.path) return;

    heading.textContent = pick.title;

    const textColumn = heading.parentElement;
    const description = textColumn && textColumn.querySelector('p:not(.featured-label)');
    if (description && pick.description) description.textContent = pick.description;

    const meta = card.querySelector('.featured-meta');
    if (meta) {
      const category = FEATURED_CATEGORY_NAMES[pick.topic] || titleCaseWord(pick.topic);
      const level = titleCaseWord(pick.level);
      const parts = [category, level];
      if (pick.interactive === 'true' || pick.interactive === true) parts.push('Interactive');
      meta.textContent = '';
      parts.forEach(function (label) {
        const span = document.createElement('span');
        span.textContent = label;
        meta.appendChild(span);
      });
    }

    const action = card.querySelector('.featured-action');
    if (action) action.setAttribute('href', pick.path);
  }

  function installLessons() {
    if (!isLessonsPage()) return;

    featureRandomLesson();

    const managedRows = [];

    LESSONS.forEach(function (definition) {
      const section = document.getElementById(definition.sectionId);
      const list = ensureLessonList(section);
      if (!section || !list) return;

      let row = list.querySelector('[' + definition.marker + ']');
      if (!row) {
        row = createLessonRow(definition);
        list.appendChild(row);
      }
      managedRows.push(row);
    });

    if (!managedRows.length) return;

    announceCatalogReady(managedRows.length);
    window.setTimeout(function () {
      updateCounts();
    }, 0);
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(updateCounts);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installLessons, { once: true });
  } else {
    installLessons();
  }
}());
