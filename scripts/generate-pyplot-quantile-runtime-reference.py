"""Generate synthetic, offline QR04 evidence. Never loaded by PyPlot."""

import argparse
from hashlib import sha256
import importlib.metadata
import json
from pathlib import Path
import sys

import numpy as np
from sklearn.linear_model import QuantileRegressor


VERSIONS = {"numpy": "2.4.6", "scipy": "1.18.0", "scikit-learn": "1.9.0"}
DATA_SEED = 20261222
SPLIT_SEED = 209
QUANTILES = [.05, .1, .25, .5, .75, .9, .95]


def synthetic_data():
    rows = []
    state = DATA_SEED
    for row in range(480):
        state = (state * 48271) % 2147483647
        predictor = ((row * 137) % 997 - 498) / 64
        noise = (state % 513 - 256) / 128
        response = 8 + predictor * 1.75 + (.625 + .1875 * abs(predictor)) * noise
        rows.append([predictor, response])
    order = list(range(len(rows)))
    state = SPLIT_SEED
    for index in range(len(order) - 1, 0, -1):
        state = (state * 48271) % 2147483647
        swap = state % (index + 1)
        order[index], order[swap] = order[swap], order[index]
    return np.asarray(rows), sorted(order[:336]), sorted(order[336:])


def mean_loss(residuals, quantile):
    return float(np.maximum(quantile * residuals, (quantile - 1) * residuals).mean())


def reference_fixture():
    versions = {name: importlib.metadata.version(name) for name in VERSIONS}
    if versions != VERSIONS or sys.version.split()[0] != "3.14.6":
        raise SystemExit(f"Reference requires Python 3.14.6 and {VERSIONS}; found {sys.version.split()[0]} and {versions}.")
    rows, training, holdout = synthetic_data()
    predictor, response = rows[:, :1], rows[:, 1]
    models = []
    for quantile in QUANTILES:
        model = QuantileRegressor(quantile=quantile, alpha=0, solver="highs")
        model.fit(predictor[training], response[training])
        models.append({
            "q": quantile,
            "trainLoss": mean_loss(response[training] - model.predict(predictor[training]), quantile),
            "holdoutLoss": mean_loss(response[holdout] - model.predict(predictor[holdout]), quantile),
        })
    x = predictor[:, 0]
    treatment = (np.arange(len(rows)) % 3 == 1).astype(float)
    signal = ((np.arange(len(rows)) * 19) % 41 - 20) / 8
    design = np.column_stack([np.ones(len(rows)), x, x*x, treatment, x*treatment, signal])
    multivariable_response = response + .2*x*x + 2*treatment - x*treatment + .3*signal
    multivariable = []
    for quantile in QUANTILES:
        model = QuantileRegressor(quantile=quantile, alpha=0, fit_intercept=False, solver="highs")
        model.fit(design[training], multivariable_response[training])
        multivariable.append({
            "q": quantile,
            "trainingLoss": mean_loss(multivariable_response[training] - model.predict(design[training]), quantile),
            "holdoutLoss": mean_loss(multivariable_response[holdout] - model.predict(design[holdout]), quantile),
        })
    evidence_bytes = rows.astype("<f8").tobytes()
    evidence_bytes += np.asarray(training + holdout, dtype="<u4").tobytes()
    return {
        "schemaVersion": 1,
        "reference": {"python": "3.14.6", **versions, "solver": "highs", "alpha": 0},
        "dataSeed": DATA_SEED,
        "splitSeed": SPLIT_SEED,
        "rows": len(rows),
        "training": len(training),
        "holdout": len(holdout),
        "inputSha256": sha256(evidence_bytes).hexdigest(),
        "models": models,
        "multivariable": multivariable,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    arguments = parser.parse_args()
    arguments.output.write_text(json.dumps(reference_fixture(), indent=2) + "\n", encoding="utf-8")
