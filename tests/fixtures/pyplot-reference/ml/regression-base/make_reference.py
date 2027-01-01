"""Works out the answers to cases.json with plain numpy, and writes reference.json.

Usage: python make_reference.py   (numpy 2.4.6)
It uses no scikit-learn and shares no code with the engine, so the two agree only if both are right. Every formula is written out below.
"""
import json
import platform
import re
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
given = json.loads((HERE / 'cases.json').read_text(encoding='utf-8'))
# Not a text, so no value of a worksheet can be mistaken for it.
BLANK = object()


def number(cell, half):
    """A cell as a number. "<0.015" is its limit, or half of it."""
    if cell is None:
        return np.nan
    if isinstance(cell, str):
        return float(cell.removeprefix('<')) / (2 if half else 1)
    return float(cell)


def learn(case, rows, sheet):
    """Learns everything before the model from these rows only. Returns a function that makes the table for any rows, and the names of its columns."""
    place = {name: index for index, (name, _) in enumerate(sheet['columns'])}
    makers, names = [], []
    steps = {step['method']: step['settings'] for step in case['numeric'] + case['category']}
    for name, kind in sorted(case['predictors'], key=lambda item: item[1] != 'numeric'):
        cells = [row[place[name]] for row in sheet['rows']]
        if kind == 'numeric':
            values = np.array([number(cell, case.get('censored') != 'use-limit') for cell in cells])
            known = np.array([v for v in values[rows] if not np.isnan(v)])
            middle = 0.0 if not len(known) else float(np.median(known) if steps['fill-number']['strategy'] == 'median' else known.sum() / len(known))
            filled = np.where(np.isnan(values), middle, values)
            centre, spread = 0.0, 1.0
            if 'standardize' in steps:
                centre = filled[rows].mean()
                spread = np.sqrt(((filled[rows] - centre) ** 2).mean()) if (filled[rows] != filled[rows][0]).any() else 1.0
            makers.append(lambda use, filled=filled, centre=centre, spread=spread: (filled[use] - centre) / spread)
            names.append(name)
            continue
        texts = [BLANK if cell is None else cell for cell in cells]
        seen = [texts[row] for row in rows]
        counts = {text: seen.count(text) for text in dict.fromkeys(seen)}
        least = steps['one-hot']['minRows']
        rare = [text for text, count in counts.items() if count < least]
        for text in counts:
            if text not in rare:
                makers.append(lambda use, texts=texts, text=text: np.array([float(texts[row] == text) for row in use]))
                names.append(f'{name}: blank' if text is BLANK else f'{name} = "{text}"')
        if rare:
            # A value that was never seen counts as rare too, if there is a rare column.
            usual = [text for text in counts if text not in rare]
            makers.append(lambda use, texts=texts, usual=usual: np.array([float(texts[row] not in usual) for row in use]))
            names.append(f'{name}: rare values')
    return lambda use: np.column_stack([make(use) for make in makers]), names


def train_model(case, rows, sheet, target):
    method, settings = case['model']['method'], case['model']['settings']
    if method == 'baseline':
        middle = np.median(target[rows]) if settings['strategy'] == 'median' else target[rows].mean()
        return lambda use: np.full(len(use), middle), []
    table, names = learn(case, rows, sheet)
    x, y = table(rows), target[rows]
    middle, level = x.mean(axis=0), y.mean()
    u, s, v = np.linalg.svd(x - middle, full_matrices=False)
    if method == 'linear':
        # The shortest of all equally good solutions.
        keep = s > max(x.shape) * np.finfo(float).eps * s[0]
        shrink = np.where(keep, 1 / np.where(keep, s, 1), 0)
    else:
        shrink = s / (s ** 2 + settings['alpha'])
    weights = v.T @ (shrink * (u.T @ (y - level)))
    return lambda use: (table(use) - middle) @ weights + level, names


def scores(actual, guess):
    error = actual - guess
    return {'rmse': float(np.sqrt((error ** 2).mean())), 'mae': float(np.abs(error).mean()), 'r2': float(1 - (error ** 2).sum() / ((actual - actual.mean()) ** 2).sum())}


answers = {}
for case in given['cases']:
    sheet, split = given['sheets'][case['sheet']], given['splits'][case['sheet']]
    target = np.array([row[-1] for row in sheet['rows']], dtype=float)
    found, folds = np.full(len(target), np.nan), []
    for fold in split['folds']:
        rows, check = np.array(fold['train']), np.array(fold['check'])
        found[check] = train_model(case, rows, sheet, target)[0](check)
        folds.append(scores(target[check], found[check])[case['measure']])
    model, names = train_model(case, np.array(split['train']), sheet, target)
    test = np.array(split['test'])
    guess = model(test)
    answers[case['name']] = {'folds': folds, 'mean': float(np.mean(folds)), 'foldPredictions': found[split['train']].tolist(), 'features': names, 'finalTest': {**scores(target[test], guess), 'predicted': guess.tolist()}}
    print(case['name'], [round(v, 4) for v in folds], round(answers[case['name']]['finalTest']['r2'], 4), len(names))

text = json.dumps({'note': 'Real output of make_reference.py, from plain numpy.', 'versions': {'python': platform.python_version(), 'numpy': np.__version__}, 'tolerance': 1e-9, 'answers': answers}, indent=1, ensure_ascii=False)
text = re.sub(r'\[\s+([^\[\]{}]*?)\s+\]', lambda m: '[' + re.sub(r'\s*\n\s*', ' ', m[1]) + ']', text)
(HERE / 'reference.json').write_text(text + '\n', encoding='utf-8')
