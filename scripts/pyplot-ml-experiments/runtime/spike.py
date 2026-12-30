"""Synthetic workloads for the ML02 runtime test. The same file runs in the browser and in ordinary Python."""
import gc
import math
import time
import warnings

import numpy as np
from scipy import sparse
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (GradientBoostingRegressor, HistGradientBoostingClassifier,
                              HistGradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import balanced_accuracy_score, log_loss, mean_absolute_error, r2_score
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVR

SEED = 20261229
SAMPLE = 25
MODELS = {
    'ridge': lambda: Ridge(),
    'hist-gradient-boosting': lambda: HistGradientBoostingRegressor(random_state=SEED),
    'gradient-boosting': lambda: GradientBoostingRegressor(random_state=SEED),
    'random-forest-100': lambda: RandomForestRegressor(100, random_state=SEED, n_jobs=1),
    'svr-rbf': lambda: SVR(),
    'mlp-100': lambda: MLPRegressor(hidden_layer_sizes=(100,), max_iter=50, random_state=SEED),
    'logistic': lambda: LogisticRegression(max_iter=300),
    'hist-gradient-boosting-class': lambda: HistGradientBoostingClassifier(random_state=SEED),
    'random-forest-100-class': lambda: RandomForestClassifier(100, random_state=SEED, n_jobs=1),
}


def make(rows, numeric=26, categorical=4, levels=6, classes=0):
    """Numeric columns with 3% missing values plus text categories. classes=0 gives a regression target."""
    rng = np.random.default_rng(SEED + rows)
    x = rng.normal(size=(rows, numeric))
    cats = rng.integers(0, levels, size=(rows, categorical))
    signal = 2 * x[:, 0] - 1.5 * x[:, 1] + np.sin(2 * x[:, 2]) + x[:, 3] * x[:, 4]
    if categorical:
        signal = signal + 0.5 * (cats[:, 0] % 3)
    # Sine can differ in its last digit between builds, and tree models magnify that. Rounding makes the input identical.
    y = np.round((signal + rng.normal(scale=0.5, size=rows)) * 64) / 64
    if classes:
        y = np.digitize(y, np.quantile(y, np.linspace(0, 1, classes + 1)[1:-1]))
    x[rng.random(x.shape) < 0.03] = np.nan
    return x, cats, y


def pipeline(model, numeric, categorical, dense=True):
    steps = [('num', Pipeline([('impute', SimpleImputer(strategy='median')), ('scale', StandardScaler())]),
              list(range(numeric)))]
    if categorical:
        steps.append(('cat', OneHotEncoder(handle_unknown='ignore', sparse_output=not dense),
                      list(range(numeric, numeric + categorical))))
    return Pipeline([('columns', ColumnTransformer(steps, sparse_threshold=0 if dense else 1)), ('model', MODELS[model]())])


def fit_case(model, rows, numeric=26, categorical=4, levels=6, classes=0, dense=True, repeats=1, budget=20):
    """Times fit and score of one fold: 80% of rows to train, 20% to score."""
    x, cats, y = make(rows, numeric, categorical, levels, classes)
    x = np.hstack([x, cats.astype(float)]) if categorical else x
    cut = int(rows * 0.8)
    fits, scores = [], []
    started = time.perf_counter()
    for index in range(repeats):
        if index and time.perf_counter() - started > budget:
            break
        pipe = pipeline(model, numeric, categorical, dense)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter('always')
            t = time.perf_counter()
            pipe.fit(x[:cut], y[:cut])
            fits.append((time.perf_counter() - t) * 1000)
        t = time.perf_counter()
        guess = pipe.predict(x[cut:])
        scores.append((time.perf_counter() - t) * 1000)
    if classes:
        metrics = {'balancedAccuracy': balanced_accuracy_score(y[cut:], guess),
                   'logLoss': log_loss(y[cut:], pipe.predict_proba(x[cut:]), labels=pipe.classes_)}
    else:
        metrics = {'r2': r2_score(y[cut:], guess), 'mae': mean_absolute_error(y[cut:], guess)}
    encoded = pipe['columns'].transform(x[:5])
    # The first held-back rows, so single predictions can be compared and not only averages.
    rows_shown = pipe.predict_proba(x[cut:cut + SAMPLE]) if classes else guess[:SAMPLE]
    return {'fitMs': fits, 'scoreMs': scores, 'metrics': {k: float(v) for k, v in metrics.items()},
            'predictions': np.ravel(rows_shown).tolist(), 'encodedWidth': int(encoded.shape[1]), 'sparse': bool(sparse.issparse(encoded)),
            'warnings': sorted({w.category.__name__ for w in caught})}


def calibrate(model, rows):
    """Predicts one fit at full size from two small fits, then measures it. A ratio of 1 is a perfect estimate."""
    x, cats, y = make(rows)
    x = np.hstack([x, cats.astype(float)])

    def timed(count):
        t = time.perf_counter()
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            pipeline(model, 26, 4).fit(x[:count], y[:count])
        return time.perf_counter() - t
    timed(100)
    small, medium = timed(rows // 8), timed(rows // 4)
    power = min(3, max(0, math.log2(medium / small)))
    estimate = medium * 4 ** power
    actual = timed(rows)
    return {'probeMs': (small + medium) * 1000, 'estimateMs': estimate * 1000, 'actualMs': actual * 1000, 'ratio': estimate / actual}


def group_folds(rows=2000):
    """Grouped folds must never share a group between training and scoring."""
    groups = np.arange(rows) // 25
    folds = GroupKFold(5).split(np.zeros((rows, 1)), groups=groups)
    return {'folds': 5, 'sharedGroups': int(sum(len(np.intersect1d(groups[a], groups[b])) for a, b in folds))}


def receive(buffer, rows, columns):
    """Copies a transferred Float64Array into Python memory and proves that every value arrived."""
    values = np.frombuffer(buffer, dtype=np.float64).reshape(rows, columns)
    return {'bytes': int(values.nbytes), 'sum': float(values.sum())}


def explain(kind, rows):
    import shap
    x, _, y = make(2000, 20, 0)
    x = np.nan_to_num(x)
    model = MODELS[kind]().fit(x[:1600], y[:1600])
    target = x[1600:1600 + rows]
    names = [f'column {index}' for index in range(x.shape[1])]
    t = time.perf_counter()
    if kind == 'ridge':
        explainer = shap.LinearExplainer(model, x[:100], feature_names=names)
    elif kind == 'svr-rbf':
        explainer = shap.PermutationExplainer(model.predict, x[:20], seed=SEED, feature_names=names)
    else:
        explainer = shap.TreeExplainer(model, feature_names=names)
    values = explainer(target)
    elapsed = (time.perf_counter() - t) * 1000
    total = values.values.sum(axis=1) + np.ravel(values.base_values)
    return {'explainMs': elapsed, 'shape': list(values.values.shape), 'inputShape': list(target.shape),
            'namesMatch': list(values.feature_names) == names, 'firstRow': values.values[0].tolist(), 'baseValue': float(np.ravel(values.base_values)[0]),
            'additivityError': float(np.abs(total - model.predict(target)).max()),
            'metrics': {'meanAbs0': float(np.abs(values.values[:, 0]).mean()), 'meanAbs1': float(np.abs(values.values[:, 1]).mean())}}


def endurance(seconds):
    """Keeps fitting until the time is up, to show that nothing ends a long job."""
    x, _, y = make(2000, 20, 0)
    x = np.nan_to_num(x)
    started = time.perf_counter()
    fits = 0
    while time.perf_counter() - started < seconds:
        MODELS['hist-gradient-boosting']().fit(x, y)
        fits += 1
    gc.collect()
    return {'seconds': time.perf_counter() - started, 'fits': fits}
