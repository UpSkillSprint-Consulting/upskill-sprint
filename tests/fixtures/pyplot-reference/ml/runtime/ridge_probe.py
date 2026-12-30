"""The smallest real model that uses every part of the ML contracts. It proves the worker, not a product feature.

ML08 replaces it with the real training engine. It is test data: the public site never includes it.
"""
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

MEASURES = {'rmse': root_mean_squared_error, 'mae': mean_absolute_error, 'r2': r2_score}


class TooLarge(Exception):
    """The table grew past the limit in the capability record."""


def make_step(step):
    settings = step['settings']
    if step['method'] == 'fill-number':
        return SimpleImputer(strategy=settings['strategy'])
    if step['method'] == 'standardize':
        return StandardScaler()
    if step['method'] == 'fill-category':
        return SimpleImputer(missing_values=np.nan, strategy='constant', fill_value=0)
    if step['method'] == 'one-hot':
        rare = settings['minRows']
        return OneHotEncoder(handle_unknown='infrequent_if_exist' if rare > 1 else 'ignore',
                             min_frequency=rare if rare > 1 else None, sparse_output=not settings['dense'])
    raise ValueError('Unknown step')


class Probe:
    def __init__(self, setup, table, target):
        """`table` has one row per projection row and one column per predictor. Blanks are NaN, and categories are codes."""
        self.setup = setup
        self.x = np.frombuffer(table, dtype=float).reshape(setup['rows'], -1)
        self.y = np.frombuffer(target, dtype=float)
        self.positions = {}

    def rows(self, name, values):
        self.positions[name] = np.frombuffer(values, dtype=np.uint32)

    def build(self, alpha):
        lanes = [(lane, Pipeline([(s['id'], make_step(s)) for s in self.setup['lanes'][lane]]), self.setup['columns'][lane])
                 for lane in ('numeric', 'category') if self.setup['columns'][lane]]
        # A sparse table makes scikit-learn use an approximate solver that stops at 1e-4 by default. That alone moved a score
        # by 5e-5 here, in ordinary Python too. A strict limit makes sparse and full tables give the same answer.
        return Pipeline([('columns', ColumnTransformer(lanes, sparse_threshold=1)), ('model', Ridge(alpha=alpha, tol=1e-12))])

    def fit(self, alpha, train):
        model, rows = self.build(alpha), self.positions[train]
        table = model[0].fit_transform(self.x[rows], self.y[rows])
        # The number of columns is known only now, so this is where the "encoded-size" check belongs.
        if table.shape[0] * table.shape[1] > self.setup['encodedCells']:
            raise TooLarge(f'The encoded table has {table.shape[0]} rows and {table.shape[1]} columns, which is over the limit')
        model[1].fit(table, self.y[rows])
        return model

    def score_fold(self, alpha, train, check, measure):
        rows = self.positions[check]
        guess = self.fit(alpha, train).predict(self.x[rows])
        return {'score': float(MEASURES[measure](self.y[rows], guess)), 'predicted': guess.tolist()}

    def finish(self, alpha, train):
        self.final = self.fit(alpha, train)
        names = []
        for lane, pipe, columns in self.final[0].transformers_:
            if lane == 'numeric':
                names += [[int(c), None] for c in columns]
            elif lane == 'category':
                encoder = pipe[-1]
                for place, (column, codes) in enumerate(zip(columns, encoder.categories_)):
                    rare = encoder.infrequent_categories_[place] if self.setup['rare'] else None
                    kept = [c for c in codes if rare is None or c not in rare]
                    names += [[int(column), int(c)] for c in kept] + ([[int(column), -1]] if rare is not None and len(rare) else [])
        return names

    def test(self, rows):
        rows = self.positions[rows]
        guess = self.final.predict(self.x[rows])
        return {'scores': {name: float(measure(self.y[rows], guess)) for name, measure in MEASURES.items()},
                'predicted': guess.tolist()}
