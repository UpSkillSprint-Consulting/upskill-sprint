"""Makes ridge-probe.json with ordinary Python and scikit-learn.

Usage: python make_reference.py   (numpy 2.4.6, scipy 1.18.0, scikit-learn 1.8.0)
It shares no code with ridge_probe.py, so the two can only agree by giving the same answer. The worksheet is made up,
and its values are stored, not worked out again in the browser: ML02 found that sine can differ in its last digit.
"""
import json
import platform
import re
from pathlib import Path

import numpy as np
import scipy
import sklearn
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import GroupKFold

HEATS, PER_HEAT, FOLDS, ALPHAS = 60, 8, 4, [0.1, 0.1 * 1000 ** (1 / 3), 0.1 * 1000 ** (2 / 3), 100.0]
rng = np.random.default_rng(20261230)
rows = HEATS * PER_HEAT
heat = np.repeat(np.arange(HEATS), PER_HEAT)
carbon = np.round(rng.normal(0.08, 0.01, HEATS)[heat] + rng.normal(0, 0.001, rows), 4)
finish = np.round(rng.normal(820, 15, rows), 1)
speed = np.round(rng.normal(3, 0.4, rows), 2)
line = rng.integers(1, 5, rows)
strength = np.round(480 + 900 * (carbon - 0.08) - 0.4 * (finish - 820) + 3 * (speed - 3)
                    + np.array([0, 6, -4, 2])[line - 1] + rng.normal(0, 3, HEATS)[heat] + rng.normal(0, 5, rows), 1)
finish[rng.choice(rows, 15, replace=False)] = np.nan
speed[rng.choice(rows, 9, replace=False)] = np.nan
line[rng.choice(rows, 12, replace=False)] = 0


def design(fit_rows, use_rows):
    """Fill, scale and encode by hand, from the training rows only."""
    parts = []
    for column in (carbon, finish, speed):
        middle = np.nanmedian(column[fit_rows])
        filled = np.where(np.isnan(column), middle, column)
        parts.append(((filled - filled[fit_rows].mean()) / filled[fit_rows].std())[use_rows])
    for level in np.unique(line[fit_rows]):
        parts.append((line[use_rows] == level).astype(float))
    return np.column_stack(parts)


def predict(alpha, fit_rows, use_rows):
    return Ridge(alpha=alpha).fit(design(fit_rows, fit_rows), strength[fit_rows]).predict(design(fit_rows, use_rows))


held = rng.permutation(HEATS)[:HEATS // 5]
train, test = np.flatnonzero(~np.isin(heat, held)), np.flatnonzero(np.isin(heat, held))
folds = [(train[a], train[b]) for a, b in GroupKFold(FOLDS).split(train, groups=heat[train])]
trials, guesses = [], {}
for alpha in ALPHAS:
    found, scores = np.full(rows, np.nan), []
    for fit_rows, check in folds:
        found[check] = predict(alpha, fit_rows, check)
        scores.append(float(root_mean_squared_error(strength[check], found[check])))
    trials.append({'alpha': alpha, 'folds': scores, 'mean': float(np.mean(scores))})
    guesses[alpha] = found[train].tolist()
best = min(trials, key=lambda item: item['mean'])['alpha']
guess = predict(best, train, test)


def blank(values):
    return [None if np.isnan(v) else float(v) for v in values]


fixture = {
    'note': 'Made-up worksheet. Scores and predictions are real output of ordinary Python, from make_reference.py.',
    'versions': {'python': platform.python_version(), 'numpy': np.__version__, 'scipy': scipy.__version__, 'scikit-learn': sklearn.__version__},
    'tolerance': 1e-9,
    'columns': {'heat': [f'H{v:03d}' for v in heat], 'carbon': blank(carbon), 'finish': blank(finish), 'speed': blank(speed),
                'line': [None if v == 0 else f'Line {v}' for v in line], 'strength': blank(strength)},
    'split': {'train': train.tolist(), 'test': test.tolist(), 'folds': [{'train': a.tolist(), 'check': b.tolist()} for a, b in folds]},
    'trials': trials, 'best': best, 'foldPredictions': guesses[best],
    'finalTest': {'rmse': float(root_mean_squared_error(strength[test], guess)), 'mae': float(mean_absolute_error(strength[test], guess)),
                  'r2': float(r2_score(strength[test], guess)), 'predicted': guess.tolist()},
    'features': ['carbon', 'finish', 'speed', 'line: (blank)', 'line: Line 1', 'line: Line 2', 'line: Line 3', 'line: Line 4'],
}
text = json.dumps(fixture, indent=1)
text = re.sub(r'\[\s+([^\[\]{}]*?)\s+\]', lambda m: '[' + re.sub(r'\s*\n\s*', ' ', m[1]) + ']', text)
Path(__file__).with_name('ridge-probe.json').write_text(text + '\n')
print(best, [t['mean'] for t in trials], fixture['finalTest']['r2'])
