# Quantile360 QR07 validation

Use **Validation options** in Quantile Regression Results. Choose an explicit, seeded random, grouped or ordered holdout, repeated K-fold, Group K-fold, or rolling-origin validation. Eligibility and stable row identities come from the pinned worksheet. Grouped folds keep complete groups together and rolling folds train on earlier order values only. Equal order values stay together, and an optional gap separates training from test.

The worker learns transformation scaling and categorical encodings on each fold's training rows, then applies that exact encoding to test rows. The fold table identifies test rows with unseen levels, invalid transformations or numerical overflow. An unavailable training fit remains visible with a reason. The separate full-data fit provides coefficients and optional inference.

Results compare out-of-sample pinball loss to a training-only empirical quantile baseline. Coverage is reported both strictly below and at or below the predicted quantile. Pooled metrics weight each scored prediction equally, including each repeat of repeated K-fold, and disclose how many folds produced a score. The fold report lists worksheet row membership and the training baseline. Baseline improvement is unavailable at zero baseline loss. Validation controls and fold membership reproduce after reopen under workspace schema 45.

The initial release scores the configured model. Automated tuning, weighted scoring and conformal intervals remain outside this implementation.
