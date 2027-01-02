"""Trains and scores the base regression models inside the ML worker.

Everything that is learned from data (fill values, scales, categories, coefficients) is learned from the training rows it is given, and from
nothing else. The same steps run again from the start for every fold. It gets row positions and numbers, never names. The held-back rows are not
here at all until the final test hands them over.
"""
import warnings

import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

MEASURES = ('rmse', 'mae', 'r2')
SAME_TARGET = 'All actual values are the same, so R² cannot be worked out'
TOO_LARGE = 'This score is too large to be written as a number'
TOO_SMALL = 'The model is not perfect, but this score is too small to be written as a number'
# Squares of numbers above about 1e150 are too large for a computer. The library would then drop a column without a word.
LARGEST = 1e100
# Scaling squares how far the values of a column are apart. Below about 1e-155 the squares are lost, and the library takes the column for a constant one.
CLOSEST = 1e-140


# What the model learns from in place of the target, how to get back, and the amount that every training value has to be above.
TARGETS = {'target-log': (np.log, np.exp, 0), 'target-log1p': (np.log1p, np.expm1, -1)}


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


def shrink(values):
    """These numbers divided by a power of two, so that the largest is between 0.5 and 1, and that power. No digit is lost, and squares stay in range."""
    power = int(np.frexp(np.abs(values).max())[1])
    return np.ldexp(values, -power), power


def grow(value, power):
    """Undoes `shrink` for one score. Gives a reason if the score does not fit in a number, and never a 0 or an infinity in its place."""
    with np.errstate(all='ignore'):
        full = float(np.ldexp(value, power))
    if not np.isfinite(full):
        return [None, TOO_LARGE]
    return [None, TOO_SMALL] if full == 0 and value != 0 else [full, None]


def score(name, actual, found):
    """One score as [value, None], or as [None, reason]. The library squares the numbers as they are: squares of tiny errors become 0, and it then reports a perfect model."""
    if name == 'r2' and (actual == actual[0]).all():
        return [None, SAME_TARGET]
    with np.errstate(all='ignore'):
        error = actual - found
    if not np.isfinite(error).all():
        return [None, TOO_LARGE]
    error, power = shrink(error)
    if name == 'mae':
        return grow(np.abs(error).mean(), power)
    if name == 'rmse':
        return grow(np.sqrt((error ** 2).mean()), power)
    # Distances from one of the values are exact enough even if all values are nearly the same. An average of the values themselves is not.
    actual, own = shrink(actual)
    apart, extra = shrink(actual - actual[0])
    with np.errstate(all='ignore'):
        lost = float(np.ldexp((error ** 2).sum() / ((apart - apart.mean()) ** 2).sum(), 2 * (power - own - extra)))
    return [1 - lost, None] if np.isfinite(lost) else [None, TOO_LARGE]


class Run:
    def __init__(self, setup, table, target, rows):
        """
        `rows` are the positions of the training rows, and `table` and `target` hold those rows and no others. `table` has a column for each
        predictor. Blanks are NaN, and categories are codes from 1, counted over the training rows.
        """
        self.lanes, self.columns, self.model, self.most = setup['lanes'], setup['columns'], setup['model'], setup['encodedCells']
        self.forward, self.back, self.above = TARGETS[setup['target']] if setup['target'] else (None, None, None)
        self.x = np.frombuffer(table.to_bytes(), dtype=float).reshape(-1, setup['predictors'])
        self.y = np.frombuffer(target.to_bytes(), dtype=float)
        self.place = {int(row): index for index, row in enumerate(np.frombuffer(rows.to_bytes(), dtype=np.uint32))}
        self.final = None

    def rows(self, positions):
        """Where these rows are in the table. A row that is not a training row is not there, so asking for one is an error."""
        return np.array([self.place[int(row)] for row in np.frombuffer(positions.to_bytes(), dtype=np.uint32)], dtype=np.intp)

    def prepare(self, rows):
        """Learns the steps before the model from these rows. Returns them with the finished table and what is worth telling the person."""
        # The steps have names of their own. The names that a person or the page gives them can be words that the library keeps for itself.
        lanes = [(lane, Pipeline([(f'step-{index}', make_step(step['method'], step['settings'])) for index, step in enumerate(self.lanes[lane])] or [('same', 'passthrough')]), self.columns[lane])
                 for lane in ('numeric', 'category') if self.columns[lane]]
        steps, x = ColumnTransformer(lanes, sparse_threshold=0), self.x[rows]
        self.can_scale(x)
        table = steps.fit_transform(x)
        if table.shape[0] * table.shape[1] > self.most:
            raise TooLarge(f'The table has {table.shape[0]} training rows and {table.shape[1]} columns after encoding, which is over the limit of this model')
        numbers = x[:, self.columns['numeric']]
        same = (np.nanmin(numbers, axis=0) == np.nanmax(numbers, axis=0)).sum() if numbers.shape[1] else 0
        return steps, table, {'same': int(same), 'wide': self.model['method'] == 'linear' and table.shape[1] >= table.shape[0]}

    def can_scale(self, x):
        """Refuses a column that is not constant, but whose values are too close together to be put on one scale."""
        numbers = x[:, self.columns['numeric']]
        if not numbers.size or all(step['method'] != 'standardize' for step in self.lanes['numeric']):
            return
        apart = np.nanmax(numbers, axis=0) - np.nanmin(numbers, axis=0)
        if ((apart > 0) & (apart < CLOSEST)).any():
            raise NotTrained('The values of a number column are less than 1e-140 apart, which is too close to put them on one scale. Use a smaller unit for that column')

    def check(self, train):
        """Refuses before any training what would fail later: numbers that are too large, or a table that is. The largest table is the one of all training rows."""
        rows = self.rows(train)
        numbers = self.x[rows][:, self.columns['numeric']]
        if np.abs(self.y[rows]).max() > LARGEST or self.model['method'] != 'baseline' and numbers.size and np.nanmax(np.abs(numbers)) > LARGEST:
            raise NotTrained('A chosen column holds numbers above 1e100. Such numbers cannot be used for training')
        if self.forward and self.y[rows].min() <= self.above:
            raise NotTrained(f'The target transform needs values above {self.above}, and a training row has one that is not')
        if self.model['method'] != 'baseline':
            self.prepare(rows)

    def fit(self, rows):
        target = self.forward(self.y[rows]) if self.forward else self.y[rows]
        model, notes, steps = make_model(self.model['method'], self.model['settings']), {'same': 0, 'wide': False}, None
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            if self.model['method'] == 'baseline':
                # The baseline looks at no column, so nothing is prepared for it.
                model.fit(np.zeros((len(rows), 1)), target)
            else:
                steps, table, notes = self.prepare(rows)
                model.fit(table, target)
        return steps, model, notes

    def guess(self, fitted, x):
        steps, model, _ = fitted
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            found = model.predict(np.zeros((len(x), 1)) if steps is None else steps.transform(x))
            # Scores and predictions are always in the unit of the worksheet.
            found = self.back(found) if self.back else found
        if not np.isfinite(found).all():
            raise NotTrained('The model predicted something that is not a number')
        if self.back and (found <= self.above).any():
            # Turned back, a very low logarithm is rounded to the limit itself. That is not a prediction: the target can come close to it, but never reach it.
            raise NotTrained(f'The model predicted a value so close to {self.above} that it cannot be told apart from it. With this target transform every value has to be above {self.above}')
        return found

    def unseen(self, fitted, rows):
        """How many of these rows have a category that no training row had."""
        steps, _, _ = fitted
        if steps is None or not self.columns['category']:
            return 0
        codes = np.nan_to_num(self.x[rows][:, self.columns['category']], nan=0)
        encoder = next(step for _, step in steps.named_transformers_['category'].steps if isinstance(step, OneHotEncoder))
        return int(np.any([~np.isin(codes[:, place], known) for place, known in enumerate(encoder.categories_)], axis=0).sum())

    def fold(self, train, check, measure):
        train, check = self.rows(train), self.rows(check)
        fitted = self.fit(train)
        found = self.guess(fitted, self.x[check])
        value, reason = score(measure, self.y[check], found)
        if value is None:
            # Without a score for every fold there is no average, so the model could never be chosen.
            raise NotTrained(reason)
        return {'score': [value, None], 'predicted': found.tolist(), 'notes': {**fitted[2], 'unseen': self.unseen(fitted, check)}}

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

    def test(self, rows, table, target):
        """Scores the held-back rows, which come here for the first time. Nothing of them is kept."""
        if any(int(row) in self.place for row in np.frombuffer(rows.to_bytes(), dtype=np.uint32)):
            raise ValueError('A training row cannot be part of the final test')
        actual = np.frombuffer(target.to_bytes(), dtype=float)
        found = self.guess(self.final, np.frombuffer(table.to_bytes(), dtype=float).reshape(len(actual), -1))
        return {'scores': {name: score(name, actual, found) for name in MEASURES}, 'predicted': found.tolist()}
