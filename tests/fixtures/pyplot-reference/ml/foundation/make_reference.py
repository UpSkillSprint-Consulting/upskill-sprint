"""Answers for the split that PyPlot's own planner makes, from ordinary Python and scikit-learn.

Usage: node make_plan.mjs, then python make_reference.py   (numpy 2.4.6, scipy 1.18.0, scikit-learn 1.8.0)
It reads only the stored rows and the row numbers of the plan. It shares no code with the model that runs in the browser.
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
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

here = Path(__file__).parent
stored = json.loads((here.parent / 'runtime' / 'ridge-probe.json').read_text())
planned = json.loads((here / 'planned-split.json').read_text())
columns, plan = stored['columns'], planned['split']
table = np.empty((len(columns['heat']), 4), dtype=object)
for place, name in enumerate(['carbon', 'finish', 'speed']):
    table[:, place] = [np.nan if value is None else value for value in columns[name]]
table[:, 3] = ['Missing' if value is None else value for value in columns['line']]
strength = np.array(columns['strength'], dtype=float)


def predict(alpha, fit_rows, use_rows):
    numbers = make_pipeline(SimpleImputer(strategy='median'), StandardScaler())
    model = make_pipeline(ColumnTransformer([('n', numbers, [0, 1, 2]), ('c', OneHotEncoder(handle_unknown='ignore'), [3])]), Ridge(alpha=alpha))
    return model.fit(table[fit_rows], strength[fit_rows]).predict(table[use_rows])


trials, guesses = [], {}
for alpha in [item['alpha'] for item in stored['trials']]:
    found, scores = np.full(len(table), np.nan), []
    for fold in plan['folds']:
        found[fold['check']] = predict(alpha, fold['train'], fold['check'])
        scores.append(float(root_mean_squared_error(strength[fold['check']], found[fold['check']])))
    trials.append({'alpha': alpha, 'folds': scores, 'mean': float(np.mean(scores))})
    guesses[alpha] = found[plan['train']].tolist()
best = min(trials, key=lambda item: item['mean'])['alpha']
test = plan['test']
guess = predict(best, plan['train'], test)
planned.update({
    'versions': {'python': platform.python_version(), 'numpy': np.__version__, 'scipy': scipy.__version__, 'scikit-learn': sklearn.__version__},
    'trials': trials, 'best': best, 'foldPredictions': guesses[best],
    'finalTest': {'rmse': float(root_mean_squared_error(strength[test], guess)), 'mae': float(mean_absolute_error(strength[test], guess)),
                  'r2': float(r2_score(strength[test], guess)), 'predicted': guess.tolist()}})
(here / 'planned-split.json').write_text(json.dumps(planned) + '\n')
print(best, planned['finalTest']['r2'])
