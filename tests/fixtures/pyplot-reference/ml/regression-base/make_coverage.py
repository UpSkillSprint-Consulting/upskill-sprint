"""Measures how often the 95% intervals of the final test hold the true score, and writes coverage.json. Takes about 15 minutes.

Usage: python make_coverage.py   (numpy 2.4.6)
For each kind of error it makes many final tests from a model whose true score is known, works out the intervals with the formulas of
uncertainty.mjs, and counts. Plain percentile intervals are counted beside them, because that is the usual and simpler way.
"""
import json
from pathlib import Path

import numpy as np

TESTS, DRAWS, SIGNAL = 2000, 999, 1.5
random = np.random.default_rng(20270101)
KINDS = {'normal': lambda n: random.normal(size=n), 'heavy tails': lambda n: random.standard_t(5, size=n) / np.sqrt(5 / 3), 'lopsided': lambda n: random.exponential(size=n) - 1}


def final_test(kind, units, each, alike):
    """Errors and actual values of one test. `alike` is the share of the variation that a whole unit has in common."""
    unit = np.repeat(np.arange(units), each)
    mix = lambda make: np.sqrt(alike) * make(units)[unit] + np.sqrt(1 - alike) * make(units * each)
    error = mix(KINDS[kind])
    return unit, error, SIGNAL * mix(KINDS['normal']) + error


def estimate(parts):
    units = parts.shape[-2]
    rows, absolute, squares, distance, square = np.moveaxis(parts.sum(-2), -1, 0)
    middle, wide = distance / rows, lambda value: value[..., None]
    spread = square - distance * middle
    own = parts[..., 4] - 2 * wide(middle) * parts[..., 3] + wide(middle) ** 2 * parts[..., 0]
    shares = [.5 * (parts[..., 2] / wide(squares) - parts[..., 0] / wide(rows)), parts[..., 1] / wide(absolute) - parts[..., 0] / wide(rows), parts[..., 2] / wide(squares) - own / wide(spread)]
    logs = np.stack([.5 * np.log(squares / rows), np.log(absolute / rows), np.log(squares / spread)], -1)
    return logs, np.sqrt(np.stack([(share ** 2).sum(-1) for share in shares], -1) * units / (units - 1))


out = []
for kind in KINDS:
    for name, each, alike in (('rows', 1, 0), ('groups of 5', 5, .5)):
        _, error, _ = final_test(kind, 400000, each, alike)
        true = np.array([0, np.log(np.abs(error).mean()), -np.log(SIGNAL ** 2 + 1)])
        for units in (10, 20, 30, 50, 100):
            held = np.zeros((2, 3))
            for _ in range(TESTS):
                unit, error, actual = final_test(kind, units, each, alike)
                actual = actual - actual.mean()
                parts = np.stack([np.bincount(unit, values, units) for values in (np.ones(len(error)), np.abs(error), error ** 2, actual, actual ** 2)], -1)
                logs, spread = estimate(parts)
                drawn, vary = estimate(parts[random.integers(0, units, size=(DRAWS, units))])
                low, high = np.quantile((drawn - logs) / vary, [.025, .975], axis=0)
                held[0] += (logs - high * spread <= true) & (true <= logs - low * spread)
                low, high = np.quantile(drawn, [.025, .975], axis=0)
                held[1] += (low <= true) & (true <= high)
            shares = [dict(zip(('rmse', 'mae', 'r2'), (row / TESTS).round(3).tolist())) for row in held]
            out.append({'errors': kind, 'unit': name, 'units': units, 'used': shares[0], 'percentile': shares[1]})
            print(out[-1], flush=True)
(Path(__file__).parent / 'coverage.json').write_text(json.dumps({'note': 'Real output of make_coverage.py. Each share is the part of the tests whose 95% interval held the true score.', 'tests': TESTS, 'draws': DRAWS, 'results': out}, indent=1) + '\n', encoding='utf-8')
