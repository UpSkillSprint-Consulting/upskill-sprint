"""Works out the answers to evaluation.json with plain numpy, and writes evaluation-reference.json.

Usage: python make_evaluation.py   (numpy 2.4.6)
It shares no code with PyPlot. It first proves from the worksheet alone that every planned split keeps its rules, then works out the scores,
with and without a changed target, and the interval of every final test score. The models are the ones written out in make_reference.py.
"""
import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np

from make_reference import scores, train_model

HERE = Path(__file__).parent
given = json.loads((HERE / 'evaluation.json').read_text(encoding='utf-8'))
sheet, DAY = given['sheet'], 86400
rows = sheet['rows']
heat = [row[0] for row in rows]
when = [datetime.fromisoformat(row[1]).timestamp() for row in rows]
target = np.array([row[-1] for row in rows], dtype=float)
DRAWS, LEVEL, LEAST = 1999, .95, 20


def prove(plan, split):
    """Every rule of a split, checked from the worksheet. Returns what it found."""
    method, gap, everything = split['method'], split.get('gapDays', 0) * DAY, set(range(len(rows)))
    train, test = set(plan['train']), set(plan['test'])
    key = (lambda row: heat[row]) if 'grouped' in method else (lambda row: ('set', plan['links'][row]) if plan['links'] and plan['links'][row] else row)
    units = {}
    for row in everything:
        units.setdefault(key(row), []).append(row)
    span = {name: (min(when[r] for r in own), max(when[r] for r in own)) for name, own in units.items()}

    def rule(learn, score, pool, start, end):
        """In time order: a unit trains only if it ends before the start, less the gap, and is scored only if it lies inside the period."""
        for name, own in units.items():
            if not set(own) <= pool:
                assert not set(own) & pool
                continue
            first, last = span[name]
            assert (set(own) <= learn) == (last + gap < start) and (set(own) <= score) == (first >= start and last < end)
            assert set(own) <= learn or not set(own) & learn
            assert set(own) <= score or not set(own) & score

    assert not train & test and abs(len(test) / len(rows) * 100 - split.get('testPercent', 20)) <= 5
    checked = []
    for fold in plan['folds']:
        learn, check = set(fold['train']), set(fold['check'])
        assert not learn & check and learn | check <= train and not {key(r) for r in learn} & {key(r) for r in check}
        checked += fold['check']
    assert len(checked) == len(set(checked)) and not {key(r) for r in train} & {key(r) for r in test}
    if 'ordered' not in method:
        assert train | test == everything and set(checked) == train and all(set(f['train']) | set(f['check']) == train for f in plan['folds'])
        return {'units': len({key(r) for r in test}), 'leftOut': 0, 'daysBetween': None}
    cut = min(when[r] for r in test)
    rule(train, test, everything, cut, math.inf)
    starts = [min(when[r] for r in fold['check']) for fold in plan['folds']] + [math.inf]
    assert starts == sorted(starts)
    for index, fold in enumerate(plan['folds']):
        rule(set(fold['train']), set(fold['check']), train, starts[index], starts[index + 1])
    return {'units': len({key(r) for r in test}), 'leftOut': len(rows) - len(train) - len(test), 'daysBetween': (cut - max(when[r] for r in train)) / DAY}


FORWARD = {None: (lambda y: y, lambda z: z), 'target-log': (np.log, np.exp), 'target-log1p': (lambda y: np.log(1 + y), lambda z: np.exp(z) - 1)}


def predict(case, learn, use):
    there, back = FORWARD[case.get('target') and case['target']['method']]
    changed = np.full(len(target), np.nan)
    changed[learn] = there(target[learn])
    return back(train_model(case, learn, sheet, changed)[0](use))


def random_numbers(seed):
    """The generator that PyPlot uses (mulberry32), written again from its definition."""
    full, state = 0xffffffff, seed
    while True:
        state = (state + 0x6d2b79f5) & full
        bits = ((state ^ (state >> 15)) * (state | 1)) & full
        bits ^= (bits + ((bits ^ (bits >> 7)) * (bits | 61) & full)) & full
        yield (bits ^ (bits >> 14)) / 2 ** 32


def estimate(actual, guess, unit, count):
    """Logarithms of RMSE, MAE and 1 - R², and their standard errors from the share of each unit. Worked out from the rows themselves."""
    error, far, size = actual - guess, actual - actual.mean(), len(actual)
    add = lambda values: np.bincount(unit, values, count)
    ones, squares, absolute, spread = np.ones(size), error ** 2, np.abs(error), far ** 2
    shares = [.5 * (add(squares) / squares.sum() - add(ones) / size), add(absolute) / absolute.sum() - add(ones) / size, add(squares) / squares.sum() - add(spread) / spread.sum()]
    return np.array([.5 * np.log(squares.mean()), np.log(absolute.mean()), np.log(squares.sum() / spread.sum())]), np.array([math.sqrt((share ** 2).sum() * count / (count - 1)) for share in shares])


def intervals(case, plan, actual, guess):
    if 'ordered' in case['split']['method']:
        return 'time'
    test = plan['test']
    keys = [heat[r] if case['split']['method'] == 'grouped' else ('set', plan['links'][r]) if plan['links'] and plan['links'][r] else r for r in test]
    names = list(dict.fromkeys(keys))
    unit = np.array([names.index(k) for k in keys])
    members = [np.flatnonzero(unit == index) for index in range(len(names))]
    if len(test) ** 2 / sum(len(own) ** 2 for own in members) < LEAST:
        return 'few'
    whole, error = estimate(actual, guess, unit, len(names))
    numbers, ratios = random_numbers(case['split'].get('seed', 11)), []
    for _ in range(DRAWS):
        drawn = [int(next(numbers) * len(names)) for _ in names]
        use = np.concatenate([members[index] for index in drawn])
        place = np.repeat(np.arange(len(drawn)), [len(members[index]) for index in drawn])
        one, own = estimate(actual[use], guess[use], place, len(drawn))
        ratios.append((one - whole) / own)
    low, high = np.quantile(ratios, [(1 - LEVEL) / 2, (1 + LEVEL) / 2], axis=0)
    ends = np.exp([whole - high * error, whole - low * error])
    return {'rmse': ends[:, 0].tolist(), 'mae': ends[:, 1].tolist(), 'r2': [1 - ends[1, 2], 1 - ends[0, 2]]}


plans, answers = {}, {}
for case in given['cases']:
    plan = given['plans'][case['plan']]
    plans.setdefault(case['plan'], prove(plan, case['split']))
    folds, found = [], {}
    for fold in plan['folds']:
        guess = predict(case, np.array(fold['train']), np.array(fold['check']))
        folds.append(scores(target[fold['check']], guess)[case['measure']])
        found.update(zip(fold['check'], guess.tolist()))
    guess = predict(case, np.array(plan['train']), np.array(plan['test']))
    actual = target[plan['test']]
    answers[case['name']] = {'folds': folds, 'foldPredictions': [found[row] for row in sorted(found)], 'finalTest': {**scores(actual, guess), 'predicted': guess.tolist()}, 'intervals': intervals(case, plan, actual, guess)}
    print(case['name'], [round(v, 3) for v in folds], {k: round(v, 3) for k, v in scores(actual, guess).items()}, answers[case['name']]['intervals'])
print(plans)
(HERE / 'evaluation-reference.json').write_text(json.dumps({'note': 'Real output of make_evaluation.py, from plain numpy.', 'numpy': np.__version__, 'plans': plans, 'answers': answers}, indent=1) + '\n', encoding='utf-8')
