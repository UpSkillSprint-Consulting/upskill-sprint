"""Makes small-ridge.json by running scikit-learn on a small made-up worksheet.

Usage: python generate.py   (numpy 2.4.6, scipy 1.18.0, scikit-learn 1.8.0, as in ML02)
The numbers are real model output. The worksheet is invented.
"""
import json
import platform
from pathlib import Path

import numpy as np
import scipy
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import GroupKFold, KFold, StratifiedKFold, TimeSeriesSplit, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

HEATS, PER_HEAT, DAY = 24, 5, 86400000
rng = np.random.default_rng(20261229)
rows = HEATS * PER_HEAT
heat = np.repeat(np.arange(HEATS), PER_HEAT)
start = 1767225600000  # 2026-01-01 UTC
time = start + heat * 2 * DAY + np.tile(np.arange(PER_HEAT), HEATS) * 3600000
carbon = np.round(rng.normal(0.08, 0.01, HEATS)[heat] + rng.normal(0, 0.001, rows), 4)
finish = np.round(rng.normal(820, 15, rows), 1)
line = rng.integers(1, 4, rows)
strength = np.round(480 + 900 * (carbon - 0.08) - 0.4 * (finish - 820) + np.array([0, 6, -4])[line - 1] + rng.normal(0, 5, rows), 1)
result = (strength > np.median(strength)).astype(int) + 1
finish[[7, 40, 93]] = np.nan
line[[12, 77]] = 0
table = np.column_stack([carbon, finish, np.where(line == 0, np.nan, line)])


def model(alpha):
    return Pipeline([
        ('columns', ColumnTransformer([
            ('number', Pipeline([('fill', SimpleImputer(strategy='median')), ('scale', StandardScaler())]), [0, 1]),
            ('category', Pipeline([('fill', SimpleImputer(strategy='constant', fill_value=0)),
                                   ('encode', OneHotEncoder(handle_unknown='ignore', sparse_output=False))]), [2])])),
        ('model', Ridge(alpha=alpha))])


def positions(values):
    return sorted(int(v) for v in values)


def folds(splitter, train, **arrays):
    return [{'train': positions(train[a]), 'check': positions(train[b])}
            for a, b in splitter.split(train, **{k: v[train] for k, v in arrays.items()})]


# The last heats are held back, so the same final test suits the grouped and the time order split.
train, test = np.flatnonzero(heat < 19), np.flatnonzero(heat >= 19)
shuffled = np.random.default_rng(1).permutation(rows)
mixed_train, mixed_test = np.sort(shuffled[24:]), np.sort(shuffled[:24])
ordered = []
for a, b in TimeSeriesSplit(4).split(np.arange(19)):
    ordered.append({'train': positions(np.flatnonzero(np.isin(heat, a))), 'check': positions(np.flatnonzero(np.isin(heat, b)))})
# Row by row in time order: the latest 24 rows are held back.
early, late = np.arange(rows - 24), np.arange(rows - 24, rows)
# Equal class shares in the final test as well as in the folds.
share_train, share_test = (np.sort(v) for v in train_test_split(np.arange(rows), test_size=24, stratify=result, random_state=1))
holdout = {'train': positions(train), 'test': positions(test)}
mixed = {'train': positions(mixed_train), 'test': positions(mixed_test)}
splits = {
    'grouped': {'holdout': holdout, 'folds': folds(GroupKFold(4), train, groups=heat)},
    'grouped-ordered': {'holdout': holdout, 'folds': ordered},
    'random': {'holdout': mixed, 'folds': folds(KFold(4, shuffle=True, random_state=1), mixed_train)},
    'ordered': {'holdout': {'train': positions(early), 'test': positions(late)}, 'folds': folds(TimeSeriesSplit(4), early)},
    'stratified': {'holdout': {'train': positions(share_train), 'test': positions(share_test)},
                   'folds': folds(StratifiedKFold(4, shuffle=True, random_state=1), share_train, y=result)},
}
trials, predictions = [], {}
for alpha in (0.1, 1.0, 100.0):
    scores, guesses = [], {}
    for fold in splits['grouped']['folds']:
        fitted = model(alpha).fit(table[fold['train']], strength[fold['train']])
        guess = fitted.predict(table[fold['check']])
        scores.append(float(root_mean_squared_error(strength[fold['check']], guess)))
        guesses.update(zip(fold['check'], guess.tolist()))
    trials.append({'alpha': alpha, 'folds': scores, 'mean': float(np.mean(scores))})
    predictions[alpha] = guesses
best = min(trials, key=lambda item: item['mean'])['alpha']
final = model(best).fit(table[train], strength[train])
guess = final.predict(table[test])


def blank(values):
    return [None if np.isnan(v) else float(v) for v in values]


fixture = {
    'note': 'Made-up worksheet. Scores, splits and predictions are real scikit-learn output from generate.py.',
    'versions': {'python': platform.python_version(), 'numpy': np.__version__, 'scipy': scipy.__version__, 'scikit-learn': sklearn.__version__},
    'columns': {'heat': [f'H{v:03d}' for v in heat], 'time': [int(v) for v in time], 'carbon': blank(carbon), 'finish': blank(finish),
                'line': [None if v == 0 else f'Line {v}' for v in line], 'strength': blank(strength), 'result': [('Low', 'High')[v - 1] for v in result]},
    'splits': splits, 'trials': trials, 'best': best,
    'foldPredictions': {'rows': sorted(predictions[best]), 'predicted': [predictions[best][r] for r in sorted(predictions[best])]},
    'finalTest': {'rmse': float(root_mean_squared_error(strength[test], guess)), 'mae': float(mean_absolute_error(strength[test], guess)),
                  'r2': float(r2_score(strength[test], guess)), 'predicted': guess.tolist()},
    'features': [str(v) for v in final['columns'].get_feature_names_out(['carbon', 'finish', 'line'])],
}
text = json.dumps(fixture, indent=1)
import re
text = re.sub(r'\[\s+([^\[\]{}]*?)\s+\]', lambda m: '[' + re.sub(r'\s*\n\s*', ' ', m[1]) + ']', text)
Path(__file__).with_name('small-ridge.json').write_text(text + '\n')
print(best, fixture['trials'], fixture['finalTest']['r2'], fixture['features'])
