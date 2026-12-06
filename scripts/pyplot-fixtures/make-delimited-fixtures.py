#!/usr/bin/env python3
"""Generate delimited-text fixtures with independent expected results.

Each fixture is written with Python's csv module (or assembled by hand where
the writer cannot produce the layout) and its expected records are produced by
reading the bytes back with csv.reader. The JavaScript adapter is compared
against these records. Python's csv module does not distinguish a quoted empty
field ("") from an unquoted empty field, so the tests map null to '' before
comparing and assert that distinction separately by hand.

Usage: python3 scripts/pyplot-fixtures/make-delimited-fixtures.py
Writes tests/fixtures/delimited/*.{csv,tsv,txt} and manifest.json (< 1 MB).
"""
import csv, io, json, os, random

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'tests', 'fixtures', 'delimited')
os.makedirs(OUT, exist_ok=True)

ROWS = [
    ['id', 'name', 'note', 'value', 'flag'],
    ['00123', 'Ana, María', 'He said "hi"', '1.50', 'TRUE'],
    ['00124', 'Zoë\tTab', 'line1\nline2', '-2', 'false'],
    ['7', 'Crlf', 'a\r\nb', '1e3', 'yes'],
    ['8', '', 'only "quotes" ""', '=SUM(A1:A2)', '@cmd'],
    ['9', 'Unicode 中文 😀', 'é € ß', '+41', ' spaced '],
    ['10', 'CR', 'x\ry', '0x1F', 'NaN'],
]

manifest = []

def expected_from(data, encoding, delimiter):
    text = data.decode(encoding)
    return [r for r in csv.reader(io.StringIO(text, newline=''), delimiter=delimiter, strict=True) if r]

def write(name, rows, delimiter=',', lineterminator='\r\n', encoding='utf-8', quoting=csv.QUOTE_MINIMAL, file_encoding=None, prefix=b'', js_encoding=None, has_bom=None):
    buf = io.StringIO(newline='')
    w = csv.writer(buf, delimiter=delimiter, lineterminator=lineterminator, quoting=quoting)
    w.writerows(rows)
    data = prefix + buf.getvalue().encode(file_encoding or encoding)
    add(name, data, encoding, delimiter, js_encoding, has_bom)

def add(name, data, decode_as, delimiter, js_encoding=None, has_bom=None, chunk_all=None):
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(data)
    manifest.append({
        'file': name, 'delimiter': delimiter, 'encoding': js_encoding, 'bom': has_bom,
        'records': expected_from(data, decode_as, delimiter),
        'bytes': len(data), 'allSplits': len(data) <= 600 if chunk_all is None else chunk_all,
    })

write('basic-crlf.csv', ROWS)
write('basic-lf.csv', ROWS, lineterminator='\n')
write('basic-cr.csv', ROWS, lineterminator='\r')
write('quote-all.csv', ROWS, quoting=csv.QUOTE_ALL)
write('semicolon-decimal.csv', [['lot', 'mass', 'yield'], ['A', '1,5', '98,2'], ['B', '2,25', '97,0'], ['C', '', '99,9']], delimiter=';')
write('pipe.csv', [['a', 'b', 'c'], ['1', 'x|y', '3'], ['4', '5', '6']], delimiter='|')
write('tab.tsv', ROWS, delimiter='\t')
write('utf8-bom.csv', ROWS, encoding='utf-8-sig', js_encoding=None, has_bom='utf-8')
# utf-16 BOMs written explicitly so byte order is fixed.
write('utf16le-bom.csv', ROWS, encoding='utf-16', file_encoding='utf-16-le', prefix=b'\xff\xfe', has_bom='utf-16le')
write('utf16be-bom.csv', ROWS, encoding='utf-16', file_encoding='utf-16-be', prefix=b'\xfe\xff', has_bom='utf-16be')
write('windows-1252.csv', [['name', 'price'], ['Café', '€5'], ['naïve', '“quoted”']], encoding='cp1252', js_encoding='windows-1252')

# Mixed line endings, blank lines, trailing delimiter and missing fields (hand assembled).
add('mixed-endings.csv', b'a,b,c\r\n1,2,3\n4,5,6\r7,8,9\r\n\r\n\n10,11,12', 'utf-8', ',')
add('ragged.csv', b'a,b,c\n1,2\n3,4,5,\n6,7,8\n9\n', 'utf-8', ',')
add('only-delimiters.csv', b'a,b,c\n,,\n1,,3\n', 'utf-8', ',')

# Excel clipboard: TSV, CRLF, quotes only when a cell contains tab/newline/quote.
write('excel-clipboard.txt', [['Heat', 'C %', 'Comment'], ['A123', '0,045', 'ok'], ['A124', '0.051', 'two\nlines'], ['A125', '', 'say "x"'], ['00126', 'TRUE', 'tab\there']], delimiter='\t')

# Larger deterministic file spanning several 64 KiB slices, with multibyte text.
rng = random.Random(1303)
alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789 ,"\né€中😀'
large = [['k', 'text', 'num']]
for i in range(2500):
    large.append([str(i).zfill(6), ''.join(rng.choice(alphabet) for _ in range(rng.randint(0, 60))), f'{rng.uniform(-1e4, 1e4):.4f}'])
write('large-mixed.csv', large)

with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT))
print(f'{len(manifest)} fixtures, {total} bytes')
assert total < 1_000_000
