// The base regression methods as Python, for the scripts and notebooks that a person downloads. They use the same library as the engine in the browser
// (regression_base.py) and refuse the same things, with the same words. The shared exporter of ML06 writes everything around them.
import {call,use} from '../../../integration/python-code.mjs';

const own=name=>use('helper',name),library=(from,name)=>use('sklearn.'+from,name),text=strings=>strings.raw[0].trim()+'\n';
const helper=(needs,code)=>Object.freeze({needs:Object.freeze(needs),code});
/** One model that first looks at its numbers. A held-back number can be too large for the scale of its column, and the browser stops there too. */
const checked=(name,from,base)=>helper([library(from,base),own('refuse_far_numbers')],`class ${name}(${base}):
    """${base}, which first refuses numbers that are too large for it."""

    def fit(self, X, y):
        refuse_far_numbers(X, y)
        return super().fit(X, y)

    def predict(self, X):
        if np.isinf(np.asarray(X, dtype=float)).any():
            raise DataProblem("The model could not be trained on this data")
        with np.errstate(all="ignore"):
            return super().predict(X)
`);
/** The same model with no target transform around it. With one, the way back to the unit of the worksheet makes this check, in its own words. */
const finite=(name,base)=>helper([own(base)],`class ${name}(${base}):
    """Stops if a prediction is not a number, such as an infinite one. It must never be scored or saved."""

    def predict(self, X):
        found = super().predict(X)
        if not np.isfinite(found).all():
            raise DataProblem("The model predicted something that is not a number")
        return found
`);
export const HELPERS=Object.freeze({
 refuse_far_numbers:helper([],text`
def refuse_far_numbers(*tables):
    """Squares of numbers above about 1e150 are too large for a computer. The library would then drop a column without a word."""
    for table in tables:
        if not (np.abs(np.asarray(table, dtype=float)) <= 1e100).all():
            raise DataProblem("A chosen column holds numbers above 1e100. Such numbers cannot be used for training")
`),
 CheckedScaler:helper([library('preprocessing','StandardScaler'),own('refuse_far_numbers')],text`
class CheckedScaler(StandardScaler):
    """StandardScaler, which first refuses columns that it would take for constant ones, although they are not."""

    def fit(self, X, y=None):
        refuse_far_numbers(np.nan_to_num(np.asarray(X, dtype=float), nan=0, posinf=np.inf, neginf=-np.inf))
        apart = np.nanmax(X, axis=0) - np.nanmin(X, axis=0)
        if ((apart > 0) & (apart < 1e-140)).any():
            raise DataProblem("The values of a number column are less than 1e-140 apart, which is too close to put them on one scale. Use a smaller unit for that column")
        return super().fit(X)
`),
 column_name:helper([],text`
def column_name(feature, category):
    """Values are in quotes, so blank cells and a value called "nan" have columns with different names."""
    return f"{feature}: blank" if category is None or category != category else f'{feature} = "{category}"'
`),
 CheckedEncoder:helper([library('preprocessing','OneHotEncoder'),own('column_name')],text`
class CheckedEncoder(OneHotEncoder):
    """OneHotEncoder with a name for each column that no other one has. The library calls the rare values "infrequent_sklearn", which can also be a real value."""

    def get_feature_names_out(self, input_features=None):
        names = []
        for place, (feature, values) in enumerate(zip(self.feature_names_in_, self.categories_)):
            rare = self.infrequent_categories_[place] if self.min_frequency is not None else None
            rare = [] if rare is None else list(rare)
            # A blank is not equal to itself, and "in" still finds it, because it is the same object.
            names += [column_name(feature, value) for value in values if value not in rare]
            names += [f"{feature}: rare values"] if rare else []
        return np.array(names, dtype=object)
`),
 CheckedBaseline:helper([library('dummy','DummyRegressor'),own('refuse_far_numbers')],text`
class CheckedBaseline(DummyRegressor):
    """DummyRegressor, which first refuses targets that are too large for it. It looks at no predictor."""

    def fit(self, X, y):
        refuse_far_numbers(y)
        return super().fit(X, y)
`),
 CheckedLinear:checked('CheckedLinear','linear_model','LinearRegression'),
 CheckedRidge:checked('CheckedRidge','linear_model','Ridge'),
 FiniteLinear:finite('FiniteLinear','CheckedLinear'),
 FiniteRidge:finite('FiniteRidge','CheckedRidge'),
 ...Object.fromEntries([['log',0,'log','exp'],['log1p',-1,'log1p','expm1']].flatMap(([name,above,there,back])=>[
  ['to_'+name,helper([own('refuse_far_numbers')],`def to_${name}(target):
    """What the model learns in place of the target. Its predictions are typical values, usually lower than the average of the same rows."""
    refuse_far_numbers(target)
    if target.min() <= ${above}:
        raise DataProblem("The target transform needs values above ${above}, and a training row has one that is not")
    return np.${there}(target)
`)],
  ['from_'+name,helper([],`def from_${name}(learned):
    """Back to the unit of the worksheet. A very low logarithm is rounded to ${above} itself, which is not a prediction."""
    with np.errstate(all="ignore"):
        found = np.${back}(learned)
    if not np.isfinite(found).all():
        raise DataProblem("The model predicted something that is not a number")
    if (found <= ${above}).any():
        raise DataProblem("The model predicted a value so close to ${above} that it cannot be told apart from it. With this target transform every value has to be above ${above}")
    return found
`)]])),
 shrink:helper([],text`
def shrink(values):
    """These numbers divided by a power of two, so that the largest is between 0.5 and 1, and that power. Squares of them stay in range."""
    power = int(np.frexp(np.abs(values).max())[1])
    return np.ldexp(values, -power), power
`),
 grow:helper([],text`
def grow(value, power):
    """Undoes shrink for one score. A score that does not fit in a number is left out with the reason, and never becomes 0."""
    with np.errstate(all="ignore"):
        full = float(np.ldexp(value, power))
    if not np.isfinite(full):
        raise ValueError("This score is too large to be written as a number")
    if full == 0 and value != 0:
        raise ValueError("The model is not perfect, but this score is too small to be written as a number")
    return full
`),
 errors_of:helper([own('shrink')],text`
def errors_of(actual, predicted):
    with np.errstate(all="ignore"):
        error = actual - predicted
    if not np.isfinite(error).all():
        raise ValueError("This score is too large to be written as a number")
    return shrink(error)
`),
 safe_rmse:helper([own('errors_of'),own('grow')],text`
def safe_rmse(actual, predicted):
    """Root mean squared error. The library squares the numbers as they are: squares of tiny errors become 0, and the model looks perfect."""
    error, power = errors_of(actual, predicted)
    return grow(np.sqrt((error ** 2).mean()), power)
`),
 safe_mae:helper([own('errors_of'),own('grow')],text`
def safe_mae(actual, predicted):
    """Mean absolute error."""
    error, power = errors_of(actual, predicted)
    return grow(np.abs(error).mean(), power)
`),
 safe_r2:helper([own('errors_of'),own('shrink')],text`
def safe_r2(actual, predicted):
    """R squared. The distances from one of the values are exact enough, also if all values are nearly the same."""
    if (actual == actual[0]).all():
        raise ValueError("All actual values are the same, so R2 cannot be worked out")
    (error, power), (near, own) = errors_of(actual, predicted), shrink(actual)
    apart, extra = shrink(near - near[0])
    with np.errstate(all="ignore"):
        lost = float(np.ldexp((error ** 2).sum() / ((apart - apart.mean()) ** 2).sum(), 2 * (power - own - extra)))
    if not np.isfinite(lost):
        raise ValueError("This score is too large to be written as a number")
    return 1 - lost
`)
});
const LEARNS={FiniteLinear:'CheckedLinear',FiniteRidge:'CheckedRidge'};
const around=name=>({model})=>call('sklearn.compose','TransformedTargetRegressor',{regressor:call('helper',LEARNS[model.name]??model.name,model.args),func:own('to_'+name),inverse_func:own('from_'+name),check_inverse:false});
export const PYTHON=Object.freeze({helpers:HELPERS,
 steps:{
  'fill-number':({fixed})=>call('sklearn.impute','SimpleImputer',{strategy:fixed('strategy')}),
  standardize:()=>call('helper','CheckedScaler'),
  /** The encoder gives blank cells a column of their own. No word stands in for them, because a worksheet could hold that word. */
  'fill-category':()=>call('sklearn.preprocessing','FunctionTransformer',{feature_names_out:'one-to-one'}),
  'one-hot':({fixed})=>{const rows=fixed('minRows');return call('helper','CheckedEncoder',{handle_unknown:rows>1?'infrequent_if_exist':'ignore',min_frequency:rows>1?rows:null,sparse_output:false});},
  /** It looks at no predictor, so the file prepares none for it. */
  baseline:({fixed})=>({...call('helper','CheckedBaseline',{strategy:fixed('strategy')}),readsPredictors:false}),
  linear:()=>call('helper','FiniteLinear'),
  ridge:({fixed})=>call('helper','FiniteRidge',{alpha:fixed('alpha'),solver:'svd'}),
  'target-log':around('log'),'target-log1p':around('log1p')
 },
 measures:{rmse:own('safe_rmse'),mae:own('safe_mae'),r2:own('safe_r2')}});
