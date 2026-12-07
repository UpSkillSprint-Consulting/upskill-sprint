#!/usr/bin/env python3
"""Writes JSON adapter fixtures and independently computed expected tables.

The reference is Python's json module plus a small, separate implementation of
the documented tabulation policy (PHASE_1_3_PARSER_CONTRACT.md, "JSON
adapter"). Output: tests/fixtures/json/*.json and tests/fixtures/json/expected.json.
Run: python3 -I scripts/pyplot-fixtures/make-json-fixtures.py
"""
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tests', 'fixtures', 'json')


class PolicyError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def reject_duplicates(pairs):
    keys = [k for k, _ in pairs]
    if len(set(keys)) != len(keys):
        raise PolicyError('INVALID_SOURCE_DATA')
    return pairs  # ordered list of (key, value): never a dict, order kept


def is_obj(v):
    return isinstance(v, list) and getattr(v, 'is_obj', False)


class Obj(list):
    is_obj = True


def load(data):
    return json.loads(data.decode('utf-8-sig'),
                      object_pairs_hook=lambda p: Obj(reject_duplicates(p)))


def compact(v):
    """Compact JSON text in source key order, matching the adapter's json-text."""
    if is_obj(v):
        return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + compact(x) for k, x in v) + '}'
    if isinstance(v, list):
        return '[' + ','.join(compact(x) for x in v) + ']'
    return json.dumps(v, ensure_ascii=False)


def cell(v, nested):
    if isinstance(v, list):
        if nested != 'json-text':
            raise PolicyError('INVALID_SOURCE_DATA')
        return compact(v)
    return v


def array_shape(a):
    if not a:
        return 'empty'
    if all(is_obj(x) for x in a):
        return 'records'
    if all(isinstance(x, list) and not is_obj(x) for x in a):
        return 'rows'
    return None


def columnar(o):
    if not is_obj(o) or not o or not all(isinstance(v, list) and not is_obj(v) for _, v in o):
        return False
    return not (len(o) == 1 and array_shape(o[0][1]) in ('records', 'rows'))


def tabulate(root, req):
    v = root
    for seg in req.get('path_segments', []):
        if is_obj(v):
            v = dict(v)[seg]
        else:
            v = v[int(seg)]
    is_root = not req.get('path_segments')
    nested = req.get('nested', 'reject')
    if is_obj(v):
        if is_root and columnar(v):
            headers = [k for k, _ in v]
            n = len(v[0][1])
            if any(len(a) != n for _, a in v):
                raise PolicyError('INVALID_SOURCE_DATA')
            rows = [[cell(a[r], nested) for _, a in v] for r in range(n)]
            return 'columns', headers, rows
        raise PolicyError('UNSUPPORTED_SOURCE')
    if not isinstance(v, list):
        raise PolicyError('UNSUPPORTED_SOURCE')
    shape = array_shape(v)
    if shape is None:
        raise PolicyError('UNSUPPORTED_SOURCE')
    if shape == 'empty':
        return 'empty', None, []
    if shape == 'records':
        headers = []
        for o in v:
            for k, _ in o:
                if k not in headers:
                    headers.append(k)
        rows = []
        for o in v:
            d = dict(o)
            rows.append([cell(d[h], nested) if h in d else None for h in headers])
        return 'records', headers, rows
    lengths = {len(a) for a in v}
    if len(lengths) > 1 and req.get('raggedRows', 'error') != 'pad':
        raise PolicyError('INVALID_SOURCE_DATA')
    width = max(lengths)
    padded = [list(a) + [None] * (width - len(a)) for a in v]
    headers = None
    body = padded
    if req.get('hasHeaders'):
        headers = padded[0]
        if any(h is not None and not isinstance(h, str) for h in headers):
            raise PolicyError('INVALID_SOURCE_DATA')
        body = padded[1:]
    return 'rows', headers, [[cell(x, nested) for x in r] for r in body]


def pointer(segments):
    return ''.join('/' + s.replace('~', '~0').replace('/', '~1') for s in segments)


# name -> (raw bytes, list of requests)
CASES = {}


def case(name, text, *requests, bom=False):
    data = text.encode('utf-8')
    if bom:
        data = b'\xef\xbb\xbf' + data
    CASES[name] = (data, list(requests) or [{}])


case('records-basic', '[{"a":1,"b":"x"},{"b":"y","c":true},{"a":null},{"c":-0.0,"a":2.5}]')
case('records-proto-keys', '[{"__proto__":{"polluted":1},"constructor":"c"},{"prototype":null,"toString":2,"__proto__":3}]',
     {}, {'nested': 'json-text'})
case('records-unicode', '[{"name":"\\u00e9t\\u00e9 \\ud83d\\ude00","\\u540d":"\u4e2d\u6587"},{"name":"tab\\tquote\\"slash\\/","\u540d":"\u2028"}]')
case('records-integer-keys', '[{"b":1,"10":2,"2":3,"a":4}]')
case('records-nested', '[{"id":1,"tags":["x","y"],"meta":{"z":1,"a":[true,null],"s":"q\\"\\n"}},{"id":2,"tags":[],"meta":{}}]',
     {}, {'nested': 'json-text'})
case('rows-headers', '[["x","y",null],[1,2,3],[4.5,"t",false]]', {'hasHeaders': True}, {})
case('rows-ragged', '[["h1","h2","h3"],[1],[1,2,3],[1,2]]', {'hasHeaders': True}, {'hasHeaders': True, 'raggedRows': 'pad'})
case('rows-bad-header', '[["a",1],[1,2]]', {'hasHeaders': True}, {})
case('rows-nested', '[[1,[2,3]],[4,{"k":5}]]', {}, {'nested': 'json-text'})
case('manual-entry', '[["Sample","Heat","Charpy J"],["S-1","H100",54.5],["S-2","H101",null],["S-3","",61]]', {'hasHeaders': True})
case('columns', '{"t":[1,2,3],"v":["a","b","c"],"ok":[true,false,null]}')
case('columns-single-scalar', '{"only":[1,2]}')
case('columns-unequal', '{"t":[1,2,3],"v":["a"]}')
case('wrapper-records', '{"meta":{"n":2,"inner":{"rows":[[1,2],[3,4]]}},"data":[{"a":1},{"a":2,"b":3}]}',
     {}, {'path_segments': ['data']}, {'path_segments': ['meta', 'inner', 'rows']})
case('wrapper-single', '{"data":[{"a":1},{"b":2}]}', {}, {'path_segments': ['data']})
case('escaped-path', '{"a/b":{"m~n":[["k"],["v"]]}}', {'path_segments': ['a/b', 'm~n'], 'hasHeaders': True})
case('empty-array', '[]')
case('empty-object', '{}')
case('mixed-array', '[{"a":1},[1]]')
case('scalar-array', '[1,2,3]')
case('scalar-top', '"text"')
case('bom-records', '[{"a":"b"}]', bom=True)
case('duplicate-key', '[{"a":1,"a":2}]')
case('numbers', '[{"i":9007199254740991,"n":-9007199254740991,"f":0.1,"e":1.5e300,"z":-0.0,"s":5e-324}]')
case('whitespace', ' \t\r\n[ { "a" : [ ] , "b" : { } } ] \n', {'nested': 'json-text'})


def main():
    os.makedirs(OUT, exist_ok=True)
    expected = {}
    total = 0
    for name, (data, requests) in CASES.items():
        fname = name + '.json'
        with open(os.path.join(OUT, fname), 'wb') as f:
            f.write(data)
        total += len(data)
        results = []
        for req in requests:
            request = {k: v for k, v in req.items() if k != 'path_segments'}
            if 'path_segments' in req:
                request['path'] = pointer(req['path_segments'])
            try:
                root = load(data)
                shape, headers, rows = tabulate(root, req)
                results.append({'request': request, 'shape': shape, 'headers': headers,
                                'columns': len(headers) if headers is not None else (len(rows[0]) if rows else 0),
                                'rows': rows})
            except PolicyError as e:
                results.append({'request': request, 'error': e.code})
            except (KeyError, IndexError):
                results.append({'request': request, 'error': 'INVALID_SOURCE_DATA'})
        expected[name] = {'file': fname, 'results': results}
    text = json.dumps(expected, ensure_ascii=False, indent=1, allow_nan=False)
    with open(os.path.join(OUT, 'expected.json'), 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    total += len(text.encode('utf-8'))
    if total >= 1_000_000:
        sys.exit('fixtures exceed 1 MB')
    print('wrote', len(CASES), 'fixtures,', total, 'bytes')


if __name__ == '__main__':
    main()
