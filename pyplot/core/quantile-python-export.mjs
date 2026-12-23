import {quantileFittedModelJson} from './quantile-model-export.mjs';
import {parseFittedQuantileArtifact} from './quantile-saved-model.mjs';

export function quantilePythonScript(data,graph,dashboard){
 const {binding:{json,modelId},options}=parseFittedQuantileArtifact(quantileFittedModelJson(data,graph,dashboard));
 const {inference,validation,scenarios}=options;
 const analysisOptions=JSON.stringify(JSON.stringify({inference,validation,scenarios}));
 return `#!/usr/bin/env python3
# Quantile360 fitted-model replay. Python 3.10+, standard library only.
# python quantile360-score.py scoring-input.json > predictions.json
# Get scoring-input.json from Stat > Regression > Score saved quantile model.
# The embedded artifact records the original solver, resolved recipe and seeds.
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

MODEL_ID = ${JSON.stringify(modelId)}
FITTED_JSON = ${JSON.stringify(json)}
if "sha256:" + hashlib.sha256(FITTED_JSON.encode("utf-8")).hexdigest() != MODEL_ID:
    raise SystemExit("The embedded fitted model does not match its identity.")
ARTIFACT = json.loads(FITTED_JSON)
ANALYSIS_OPTIONS = json.loads(${analysisOptions})
MODEL = ARTIFACT["model"]
NUMERIC = ARTIFACT["recipe"]["options"]["numeric"]
PREDICTORS = NUMERIC + ARTIFACT["recipe"]["options"]["factors"]
SOURCE = ARTIFACT["source"]
PIN = {key: SOURCE[key] for key in ("datasetId", "version")}
TRANSFORMS = {"identity": float, "log": math.log, "sqrt": math.sqrt}


def numeric(value):
    return type(value) in (int, float) and abs(value) <= sys.float_info.max


def same_level(a, b):
    return (numeric(a) and numeric(b) or type(a) is type(b)) and a == b


def crosses(lower, upper):
    return lower - upper > 16 * sys.float_info.epsilon * max(abs(lower), abs(upper))


def encode(projected, term):
    kind = term["kind"]
    if kind == "intercept":
        return 1.0
    if kind == "interaction":
        return encode(projected, term["left"]) * encode(projected, term["right"])
    value = projected[term["columnId"]]
    if kind == "indicator":
        return float(same_level(value, term["level"]))
    return value ** term["degree"]


def interval(points, crossing, specification):
    kind, coverage = specification["kind"], specification["coverage"]
    result = {"kind": kind, "coverage": coverage, "lower": None, "upper": None}

    def find(q):
        return next((point for point in points if abs(point["q"] - q) <= 1e-12), {})

    if kind == "central":
        tail = (1 - coverage) / 2
        lower, upper = find(tail), find(1 - tail)
        a, b = lower.get("value"), upper.get("value")
        if a is None or b is None:
            result["reason"] = "Both fitted endpoint quantiles are required."
        elif crosses(a, b) or any(item["from"] >= lower["q"] and item["to"] <= upper["q"] for item in crossing):
            result["reason"] = "The fitted quantiles cross within this range."
        else:
            if a > b:
                a = b = a / 2 + b / 2
            result.update(lower=a, upper=b, lowerQuantile=lower["q"], upperQuantile=upper["q"])
    else:
        point = find(coverage if kind == "upper" else 1 - coverage)
        if point.get("value") is None:
            result["reason"] = "The fitted endpoint quantile is required."
        else:
            result[kind] = point["value"]
            result[kind + "Quantile"] = point["q"]
    return result


def score_row(row, mapping, allow, specification):
    values = row["values"]
    base = {"id": row["id"], "status": "unavailable"}
    coding = MODEL["metadata"]
    for column in PREDICTORS:
        value = values.get(mapping[column])
        if value is None or value == "":
            return dict(base, reason="A fitted predictor is missing.", columnId=column)
    extra = []
    for column in NUMERIC:
        bounds = MODEL["numericDomain"][column]
        value = values[mapping[column]]
        if not numeric(value):
            return dict(base, reason="A numeric predictor requires a finite number.", columnId=column)
        if not bounds["min"] <= value <= bounds["max"]:
            extra.append(dict(bounds, columnId=column, value=value))
    projected = {}
    for column in PREDICTORS:
        settings = coding[column]
        value = values[mapping[column]]
        if "levels" in settings:
            if not any(same_level(value, level) for level in settings["levels"]):
                return dict(base, reason="Unseen categorical level", columnId=column)
        else:
            try:
                value = TRANSFORMS[settings["transform"]](value)
                if settings["standardize"]:
                    value = (value / settings["magnitude"] - settings["center"]) / settings["scale"]
                if not math.isfinite(value):
                    raise ValueError()
            except (ValueError, OverflowError):
                return dict(base, reason="Outside the fitted transformation domain", columnId=column)
        projected[column] = value
    try:
        features = [encode(projected, term) for term in MODEL["terms"]]
        if not all(math.isfinite(value) for value in features):
            raise OverflowError()
    except OverflowError:
        return dict(base, reason="Encoded predictor exceeds numerical precision")
    if extra and not allow:
        return dict(base, reason="Numeric predictors exceed the fitted data range.", extrapolation=extra)
    points, crossing, previous = [], [], None
    for fitted in MODEL["quantiles"]:
        q = fitted["q"]
        if "reason" in fitted:
            points.append(dict(q=q, value=None, reason=fitted["reason"]))
            continue
        value = 0.0
        for feature, coefficient in zip(features, fitted["coefficients"]):
            value += feature * coefficient
        if not math.isfinite(value):
            points.append(dict(q=q, value=None, reason="Prediction exceeds numerical precision."))
            continue
        if previous and crosses(previous["value"], value):
            crossing.append({"from": previous["q"], "to": q})
        previous = dict(q=q, value=value)
        points.append(previous)
    result = dict(base, status="scored" if previous else "unavailable",
                  predictions=points, crossings=crossing, extrapolation=extra)
    if specification:
        result["range"] = interval(points, crossing, specification)
    return result


def score(data):
    if data.get("modelId") != MODEL_ID:
        raise ValueError("The scoring input does not match this fitted model. Export new scoring input from the selected model.")
    if data.get("modelPin") != PIN:
        raise ValueError("The requested worksheet revision does not match the fitted model.")
    mapping, rows = data["mapping"], data["rows"]
    if set(mapping) != set(MODEL["metadata"]) or not all(
        isinstance(name, str) and 0 < len(name) <= 128 for name in mapping.values()
    ) or len(set(mapping.values())) != len(mapping):
        raise ValueError("Map each fitted predictor to a distinct scenario column.")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 1000:
        raise ValueError("Supply 1 to 1000 scenario rows.")
    allow = data.get("allowExtrapolation", False)
    specification = data.get("range")
    if type(allow) is not bool or (specification is not None and (
        specification.get("kind") not in ("central", "lower", "upper") or
        not numeric(specification.get("coverage")) or not 0 < specification["coverage"] < 1
    )):
        raise ValueError("Choose a valid range and extrapolation preference.")
    ids = set()
    for row in rows:
        if not isinstance(row["id"], str) or not 0 < len(row["id"]) <= 128 or row["id"] in ids:
            raise ValueError("Scenario row identifiers must be distinct nonempty strings.")
        ids.add(row["id"])
    return {"modelPin": PIN, "rangeKind": "conditional-quantile-range",
            "rows": [score_row(row, mapping, allow, specification) for row in rows]}


def main():
    parser = argparse.ArgumentParser(description="Replay the fitted Quantile360 model on mapped input rows.")
    parser.add_argument("input", type=Path, help="Quantile360 scoring-input JSON")
    args = parser.parse_args()
    try:
        if args.input.stat().st_size > 16 * 1024 * 1024:
            raise ValueError("Choose a scoring input file up to 16 MiB.")
        data = json.loads(args.input.read_text(encoding="utf-8-sig"))
        result = score(data)
        print(json.dumps(result, ensure_ascii=True, allow_nan=False, indent=2))
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
        parser.exit(2, "Scoring failed: " + str(error) + chr(10))


if __name__ == "__main__":
    main()
`;
}
