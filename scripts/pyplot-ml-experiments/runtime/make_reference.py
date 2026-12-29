"""Writes reference.json with ordinary Python and the same package versions. Usage: python make_reference.py < cases.json"""
import json
import platform
import sys
from pathlib import Path

import numpy
import scipy
import shap
import sklearn
import spike

cases = {}
for case in json.load(sys.stdin):
    args = {k: v for k, v in case['args'].items() if k not in ('repeats', 'budget')}
    cases[case['id']] = getattr(spike, case['name'])(**args)['metrics']
versions = {'python': platform.python_version(), 'numpy': numpy.__version__, 'scipy': scipy.__version__,
            'sklearn': sklearn.__version__, 'shap': shap.__version__}
Path(__file__).with_name('reference.json').write_text(json.dumps({'versions': versions, 'cases': cases}, indent=1) + '\n')
