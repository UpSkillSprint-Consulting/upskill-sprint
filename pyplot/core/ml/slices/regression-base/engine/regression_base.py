"""Trains and scores the base regression models inside the ML worker.

Everything that is learned from data (fill values, scales, categories, coefficients) is learned from the training rows it is given, and from
nothing else. The same steps run again from the start for every fold. It gets row positions and numbers, never names.
"""
import warnings

import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

MEASURES = {'rmse': root_mean_squared_error, 'mae': mean_absolute_error, 'r2': r2_score}
SAME_TARGET = 'All actual values are the same, so R² cannot be worked out'
# Squares of numbers above about 1e150 are too large for a computer. The library would then drop a column without a word.
LARGEST = 1e100


class TooLarge(Exception):
    """The table grew past the limit of the model."""


class NotTrained(Exception):
    """The model gave something that is not a usable number."""


def make_step(method, settings):
    if method == 'fill-number':
        # The split already refuses a column that is blank in every training row. If one came through, it must not vanish and shift the others.
        return SimpleImputer(strategy=settings['strategy'], keep_empty_features=True)
    if method == 'standardize':
        return StandardScaler()
    if method == 'fill-category':
        # Code 0 means blank. No category has it, so blank is a category of its own.
        return SimpleImputer(strategy='constant', fill_value=0, keep_empty_features=True)
    if method == 'one-hot':
        rare = settings['minRows']
        return OneHotEncoder(handle_unknown='infrequent_if_exist' if rare > 1 else 'ignore', min_frequency=rare if rare > 1 else None, sparse_output=False)
    raise ValueError('Unknown step')


def make_model(method, settings):
    if method == 'baseline':
        return DummyRegressor(strategy=settings['strategy'])
    if method == 'linear':
        return LinearRegression()
    if method == 'ridge':
        # The default squares the table first, which loses digits when columns have very different sizes.
        return Ridge(alpha=settings['alpha'], solver='svd')
    raise ValueError('Unknown model')


class Run:
    def __init__(self, setup, table, target):
        """`table` has a row for each projection row and a column for each predictor. Blanks are NaN, and categories are codes from 1."""
        self.lanes, self.columns, self.model, self.most = setup['lanes'], setup['columns'], setup['model'], setup['encodedCells']
        self.x = np.frombuffer(table.to_bytes(), dtype=float).reshape(setup['rows'], -1)
        self.y = np.frombuffer(target.to_bytes(), dtype=float)
        self.final = None

    def rows(self, positions):
        return np.frombuffer(positions.to_bytes(), dtype=np.uint32)

    def prepare(self, rows):
        """Learns the steps before the model from these rows. Returns them with the finished table and what is worth telling the person."""
        lanes = [(lane, Pipeline([(step['id'], make_step(step['method'], step['settings'])) for step in self.lanes[lane]] or [('same', 'passthrough')]), self.columns[lane])
                 for lane in ('numeric', 'category') if self.columns[lane]]
        steps, x = ColumnTransformer(lanes, sparse_threshold=0), self.x[rows]
        table = steps.fit_transform(x)
        if table.shape[0] * table.shape[1] > self.most:
            raise TooLarge(f'The table has {table.shape[0]} training rows and {table.shape[1]} columns after encoding, which is over the limit of this model')
        numbers = x[:, self.columns['numeric']]
        same = (np.nanmin(numbers, axis=0) == np.nanmax(numbers, axis=0)).sum() if numbers.shape[1] else 0
        return steps, table, {'same': int(same), 'wide': self.model['method'] == 'linear' and table.shape[1] >= table.shape[0]}

    def check(self, train):
        """Refuses before any training what would fail later: numbers that are too large, or a table that is. The largest table is the one of all training rows."""
        rows = self.rows(train)
        numbers = self.x[rows][:, self.columns['numeric']]
        if np.abs(self.y[rows]).max() > LARGEST or self.model['method'] != 'baseline' and numbers.size and np.nanmax(np.abs(numbers)) > LARGEST:
            raise NotTrained('A chosen column holds numbers above 1e100. Such numbers cannot be used for training')
        if self.model['method'] != 'baseline':
            self.prepare(rows)

    def fit(self, rows):
        model, notes, steps = make_model(self.model['method'], self.model['settings']), {'same': 0, 'wide': False}, None
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            if self.model['method'] == 'baseline':
                # The baseline looks at no column, so nothing is prepared for it.
                model.fit(np.zeros((len(rows), 1)), self.y[rows])
            else:
                steps, table, notes = self.prepare(rows)
                model.fit(table, self.y[rows])
        return steps, model, notes

    def guess(self, fitted, rows):
        steps, model, _ = fitted
        x = self.x[rows]
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            found = model.predict(np.zeros((len(rows), 1)) if steps is None else steps.transform(x))
        if not np.isfinite(found).all():
            raise NotTrained('The model predicted something that is not a number')
        return found

    def unseen(self, fitted, rows):
        """How many of these rows have a category that no training row had."""
        steps, _, _ = fitted
        if steps is None or not self.columns['category']:
            return 0
        codes = np.nan_to_num(self.x[rows][:, self.columns['category']], nan=0)
        encoder = next(step for _, step in steps.named_transformers_['category'].steps if isinstance(step, OneHotEncoder))
        return int(np.any([~np.isin(codes[:, place], known) for place, known in enumerate(encoder.categories_)], axis=0).sum())

    def score(self, name, rows, found):
        actual = self.y[rows]
        if name == 'r2' and (actual == actual[0]).all():
            return [None, SAME_TARGET]
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            value = float(MEASURES[name](actual, found))
        if not np.isfinite(value):
            raise NotTrained('A score is not a number')
        return [value, None]

    def fold(self, train, check, measure):
        train, check = self.rows(train), self.rows(check)
        fitted = self.fit(train)
        found = self.guess(fitted, check)
        return {'score': self.score(measure, check, found), 'predicted': found.tolist(), 'notes': {**fitted[2], 'unseen': self.unseen(fitted, check)}}

    def finish(self, train):
        """Fits on all training rows and keeps that model. Returns where each column of its table came from: [predictor, code], [predictor, None] for a number, [predictor, -1] for rare values together."""
        self.final = self.fit(self.rows(train))
        steps, _, notes = self.final
        names = []
        if steps is not None:
            names += [[int(column), None] for column in self.columns['numeric']]
            if self.columns['category']:
                encoder = next(step for _, step in steps.named_transformers_['category'].steps if isinstance(step, OneHotEncoder))
                for place, (column, codes) in enumerate(zip(self.columns['category'], encoder.categories_)):
                    rare = encoder.infrequent_categories_[place] if encoder.min_frequency is not None else None
                    names += [[int(column), int(code)] for code in codes if rare is None or code not in rare] + ([[int(column), -1]] if rare is not None and len(rare) else [])
        return {'names': names, 'notes': {**notes, 'unseen': 0}}

    def test(self, rows):
        rows = self.rows(rows)
        found = self.guess(self.final, rows)
        return {'scores': {name: self.score(name, rows, found) for name in MEASURES}, 'predicted': found.tolist()}
