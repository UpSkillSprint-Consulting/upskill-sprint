#!/usr/bin/env python3
"""Generate Excel fixtures for tests/pyplot-xlsx-adapter.test.js.

Workbooks are written by independent producers (xlsxwriter, openpyxl,
LibreOffice, and hand-written OPC XML for features those libraries cannot
emit). expected.json records what each fixture was *written* to contain; it is
computed here from the intended values, never from the PyPlot parser.

Usage: python3 scripts/pyplot-fixtures/make-xlsx-fixtures.py [outdir]
Requires openpyxl 3.1.x, xlsxwriter 3.2.x; LibreOffice (soffice) optional.
"""
import datetime as dt
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

import openpyxl
import xlsxwriter
from openpyxl.worksheet.table import Table

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'tests', 'fixtures', 'xlsx')
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)
EXPECTED = {}


def p(name):
    return os.path.join(OUT, name)


# Raw cell encodings mirrored by the JS test: s=string n=number b=boolean
# e=error serial=date/time serial with kind, uncached=formula without value.
def S(v): return {'t': 's', 'v': v}
def N(v): return {'t': 'n', 'v': v}
def B(v): return {'t': 'b', 'v': v}
def E(v): return {'t': 'e', 'v': v}
def D(v, kind): return {'t': 'serial', 'v': v, 'kind': kind}
UNC = {'t': 'uncached'}


def serial(value, date1904=False):
    """Excel serial for a date/datetime/time, independent of any writer."""
    if isinstance(value, dt.time):
        return (value.hour * 3600 + value.minute * 60 + value.second + value.microsecond / 1e6) / 86400
    if not isinstance(value, dt.datetime):
        value = dt.datetime(value.year, value.month, value.day)
    epoch = dt.datetime(1904, 1, 1) if date1904 else dt.datetime(1899, 12, 31)
    delta = value - epoch
    days = delta.days + (delta.seconds + delta.microseconds / 1e6) / 86400
    if not date1904 and days > 59:
        days += 1  # Lotus 1900 leap-year anomaly (serial 60 = 1900-02-29)
    return days


def a1(row, col):
    s = ''
    col += 1
    while col:
        col, r = divmod(col - 1, 26)
        s = chr(65 + r) + s
    return f'{s}{row + 1}'


def rewrite(path, changes, drop=(), add=None):
    """Rewrite selected parts of a ZIP package (text replacement or full bytes)."""
    src = zipfile.ZipFile(path)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as out:
        for info in src.infolist():
            if info.filename in drop:
                continue
            data = src.read(info.filename)
            ch = changes.get(info.filename)
            if callable(ch):
                data = ch(data)
            elif ch is not None:
                data = ch
            out.writestr(info.filename, data)
        for name, data in (add or {}).items():
            out.writestr(name, data)
    src.close()
    with open(path, 'wb') as f:
        f.write(buf.getvalue())


# ---------------------------------------------------------------------------
# 1. types.xlsx — xlsxwriter: value types, number formats, sheet visibility.
def make_types():
    name = 'types.xlsx'
    wb = xlsxwriter.Workbook(p(name))
    ws = wb.add_worksheet('Types')
    hidden = wb.add_worksheet('Hidden')
    secret = wb.add_worksheet('Secret')
    bold = wb.add_format({'bold': True})
    fmt = lambda code: wb.add_format({'num_format': code})
    cells = {}

    def put(row, col, writer, expected):
        writer(row, col)
        cells[a1(row, col)] = expected

    r = 0
    put(r, 0, lambda a, b: ws.write_string(a, b, 'Label'), S('Label'))
    put(r, 1, lambda a, b: ws.write_string(a, b, 'Value'), S('Value'))
    put(r, 3, lambda a, b: ws.write_string(a, b, 'Note'), S('Note'))
    values = [
        ('zero', lambda a, b: ws.write_number(a, b, 0), N(0)),
        ('negative', lambda a, b: ws.write_number(a, b, -1.5), N(-1.5)),
        ('tiny', lambda a, b: ws.write_number(a, b, 1.5e-10), N(1.5e-10)),
        ('avogadro', lambda a, b: ws.write_number(a, b, 6.02214076e23), N(6.02214076e23)),
        ('bigint', lambda a, b: ws.write_number(a, b, 12345678901234567), N(float(12345678901234567))),
        ('huge', lambda a, b: ws.write_number(a, b, 1e300), N(1e300)),
        ('percent', lambda a, b: ws.write_number(a, b, 0.125, fmt('0.00%')), N(0.125)),
        ('leading zeros', lambda a, b: ws.write_string(a, b, '00123'), S('00123')),
        ('true', lambda a, b: ws.write_boolean(a, b, True), B(True)),
        ('false', lambda a, b: ws.write_boolean(a, b, False), B(False)),
        ('formula number', lambda a, b: ws.write_formula(a, b, '=1+1', None, 2), N(2)),
        ('formula text', lambda a, b: ws.write_formula(a, b, '="a"&"b"', None, 'ab'), S('ab')),
        ('formula bool', lambda a, b: ws.write_formula(a, b, '=TRUE()', None, True), B(True)),
        ('formula uncached', lambda a, b: ws.write_formula(a, b, '=1+2', None, ''), UNC),
    ]
    for code in ['#DIV/0!', '#N/A', '#NAME?', '#NULL!', '#NUM!', '#REF!', '#VALUE!']:
        values.append(('error ' + code, (lambda c: lambda a, b: ws.write_formula(a, b, '=NA()', None, c))(code), E(code)))
    values += [
        ('rich', lambda a, b: ws.write_rich_string(a, b, bold, 'Bold', ' and plain'), S('Bold and plain')),
        ('padded', lambda a, b: ws.write_string(a, b, '  padded  '), S('  padded  ')),
        ('multiline', lambda a, b: ws.write_string(a, b, 'line1\nline2'), S('line1\nline2')),
        ('control', lambda a, b: ws.write_string(a, b, '\x01ctl'), S('\x01ctl')),
        ('literal escape', lambda a, b: ws.write_string(a, b, '_x0041_'), S('_x0041_')),
        ('unicode', lambda a, b: ws.write_string(a, b, '\U0001F600 \u00fcn\u00ef \u65e5\u672c'), S('\U0001F600 \u00fcn\u00ef \u65e5\u672c')),
        ('markup', lambda a, b: ws.write_string(a, b, '<b>&amp;"\''), S('<b>&amp;"\'')),
        ('date', lambda a, b: ws.write_datetime(a, b, dt.datetime(2024, 2, 29), fmt('yyyy-mm-dd')), D(serial(dt.datetime(2024, 2, 29)), 'date')),
        ('time', lambda a, b: ws.write_datetime(a, b, dt.time(13, 30, 15), fmt('hh:mm:ss')), D(serial(dt.time(13, 30, 15)), 'time')),
        ('datetime', lambda a, b: ws.write_datetime(a, b, dt.datetime(2024, 1, 2, 3, 4, 5), fmt('yyyy-mm-dd hh:mm:ss')), D(serial(dt.datetime(2024, 1, 2, 3, 4, 5)), 'datetime')),
        ('builtin 14', lambda a, b: ws.write_number(a, b, 45000, fmt(14)), D(45000, 'date')),
        ('builtin 22', lambda a, b: ws.write_number(a, b, 45000.25, fmt(22)), D(45000.25, 'datetime')),
        ('elapsed', lambda a, b: ws.write_number(a, b, 1.5, fmt('[h]:mm:ss')), N(1.5)),
        ('quoted literal', lambda a, b: ws.write_number(a, b, 45001, fmt('"Day "dd')), D(45001, 'date')),
        ('colour', lambda a, b: ws.write_number(a, b, 3.25, fmt('[Red]0.00')), N(3.25)),
        ('minutes', lambda a, b: ws.write_number(a, b, 0.01, fmt('mm:ss')), D(0.01, 'time')),
        ('ampm', lambda a, b: ws.write_number(a, b, 0.75, fmt('h AM/PM')), D(0.75, 'time')),
        ('month year', lambda a, b: ws.write_number(a, b, 45002, fmt('mmm yyyy')), D(45002, 'date')),
        ('scientific', lambda a, b: ws.write_number(a, b, 12345, fmt('0.00E+00')), N(12345)),
        ('serial 60', lambda a, b: ws.write_number(a, b, 60, fmt('yyyy-mm-dd')), D(60, 'date')),
    ]
    r = 1
    for label, writer, expected in values:
        if label == 'rich':
            r += 1  # leave an empty row inside the range
        put(r, 0, (lambda t: lambda a, b: ws.write_string(a, b, t))(label), S(label))
        put(r, 1, writer, expected)
        r += 1
    # Column C stays empty; D holds a few notes; a style-only cell is blank.
    put(1, 3, lambda a, b: ws.write_number(a, b, 7), N(7))
    put(r - 1, 3, lambda a, b: ws.write_string(a, b, 'last'), S('last'))
    ws.write_blank(r + 3, 6, None, bold)  # styled blank cell: must not extend used range
    hidden.write_string(0, 0, 'hidden value')
    hidden.hide()
    secret.write_string(0, 0, 'secret value')
    secret.very_hidden()
    chart = wb.add_chart({'type': 'line'})
    chart.add_series({'values': '=Types!$B$2:$B$4'})
    cs = wb.add_chartsheet('Chart1')
    cs.set_chart(chart)
    wb.close()
    last_row = r
    EXPECTED[name] = {
        'dateSystem': '1900',
        'sheets': [
            {'name': 'Types', 'type': 'worksheet', 'visibility': 'visible', 'usedRange': f'A1:D{last_row}'},
            {'name': 'Hidden', 'type': 'worksheet', 'visibility': 'hidden', 'usedRange': 'A1'},
            {'name': 'Secret', 'type': 'worksheet', 'visibility': 'veryHidden', 'usedRange': 'A1'},
            {'name': 'Chart1', 'type': 'chartsheet', 'visibility': 'visible', 'usedRange': None},
        ],
        'grids': [{'sheet': 'Types', 'range': f'A1:D{last_row}', 'cells': cells}],
    }


# 2. dates1904.xlsx — 1904 date system.
def make_1904():
    name = 'dates1904.xlsx'
    wb = xlsxwriter.Workbook(p(name), {'date_1904': True})
    ws = wb.add_worksheet('Dates')
    f = wb.add_format({'num_format': 'yyyy-mm-dd'})
    g = wb.add_format({'num_format': 'yyyy-mm-dd hh:mm'})
    cells = {}
    for i, d in enumerate([dt.datetime(1904, 1, 1), dt.datetime(1904, 1, 2), dt.datetime(2000, 1, 1), dt.datetime(2024, 12, 31)]):
        ws.write_datetime(i, 0, d, f)
        cells[a1(i, 0)] = D(serial(d, True), 'date')
    ws.write_datetime(0, 1, dt.datetime(2020, 6, 1, 12, 0), g)
    cells['B1'] = D(serial(dt.datetime(2020, 6, 1, 12, 0), True), 'datetime')
    wb.close()
    EXPECTED[name] = {'dateSystem': '1904', 'grids': [{'sheet': 'Dates', 'range': 'A1:B4', 'cells': cells}]}


# 3. inline.xlsx — xlsxwriter constant_memory writes inline strings.
def make_inline():
    name = 'inline.xlsx'
    wb = xlsxwriter.Workbook(p(name), {'constant_memory': True})
    ws = wb.add_worksheet('Inline')
    bold = wb.add_format({'bold': True})
    ws.write_string(0, 0, 'inline text')
    ws.write_rich_string(0, 1, 'plain ', bold, 'bold')
    ws.write_string(0, 2, ' keep ')
    ws.write_string(1, 0, '\x07bell')
    ws.write_number(1, 1, 42)
    wb.close()
    EXPECTED[name] = {'dateSystem': '1900', 'grids': [{'sheet': 'Inline', 'range': 'A1:C2', 'cells': {
        'A1': S('inline text'), 'B1': S('plain bold'), 'C1': S(' keep '), 'A2': S('\x07bell'), 'B2': N(42)}}]}


# 4. tables.xlsx — tables with header/totals, defined names of every kind.
def make_tables():
    name = 'tables.xlsx'
    wb = xlsxwriter.Workbook(p(name))
    ws = wb.add_worksheet('Sales Data')
    other = wb.add_worksheet("It's")
    rows = [['North', 10, 1.5], ['South', 20, 2.5], ['East', 30, 3.5], ['West', 40, 4.5]]
    ws.add_table('A1:C6', {'name': 'SalesTbl', 'data': rows, 'total_row': True, 'columns': [
        {'header': 'Region', 'total_string': 'Total'},
        {'header': 'Units', 'total_function': 'sum', 'total_value': 100},
        {'header': 'Price', 'total_function': 'average', 'total_value': 3}]})
    ws.add_table('E2:F3', {'name': 'NoHeader', 'header_row': False, 'data': [[1, 2], [3, 4]]})
    other.write_row(0, 0, ['k', 'v'])
    other.write_row(1, 0, ['a', 1])
    other.write_row(2, 0, ['b', 2])
    wb.define_name('DataBlock', "='Sales Data'!$A$1:$C$5")
    wb.define_name("'Sales Data'!LocalName", "='Sales Data'!$B$2:$B$5")
    wb.define_name("It's!LocalName", "='It''s'!$A$1:$B$3")
    wb.define_name('WholeCols', "='Sales Data'!$A:$B")
    wb.define_name('WholeRows', "='Sales Data'!$2:$3")
    wb.define_name('RelRef', "='Sales Data'!A2:B3")
    wb.define_name('SingleCell', "='It''s'!$B$2")
    wb.define_name('MultiArea', "='Sales Data'!$A$1,'Sales Data'!$C$3")
    wb.define_name('BadRef', '=#REF!')
    wb.define_name('Konst', '=0.5')
    wb.define_name('ExtRef', '=[1]Sheet1!$A$1')
    wb.define_name('FormulaName', "=SUM('Sales Data'!$B$2:$B$5)")
    wb.define_name('Blank', "='It''s'!$K:$L")
    ws.print_area('A1:C6')
    wb.close()
    region = {'A1': S('Region'), 'B1': S('Units'), 'C1': S('Price')}
    for i, (a, b, c) in enumerate(rows):
        region[f'A{i + 2}'] = S(a); region[f'B{i + 2}'] = N(b); region[f'C{i + 2}'] = N(c)
    EXPECTED[name] = {
        'tables': [
            {'name': 'SalesTbl', 'sheet': 'Sales Data', 'ref': 'A1:C6', 'headerRowCount': 1, 'totalsRowCount': 1,
             'headers': ['Region', 'Units', 'Price'], 'rows': [[S(a), N(b), N(c)] for a, b, c in rows]},
            {'name': 'NoHeader', 'sheet': 'Sales Data', 'ref': 'E2:F3', 'headerRowCount': 0, 'totalsRowCount': 0,
             'headers': None, 'rows': [[N(1), N(2)], [N(3), N(4)]]},
        ],
        'names': {
            'DataBlock': {'scope': 'workbook', 'sheet': 'Sales Data', 'address': 'A1:C5'},
            'LocalName@Sales Data': {'scope': 'worksheet', 'sheet': 'Sales Data', 'address': 'B2:B5'},
            "LocalName@It's": {'scope': 'worksheet', 'sheet': "It's", 'address': 'A1:B3'},
            'WholeCols': {'scope': 'workbook', 'sheet': 'Sales Data', 'address': 'A1:B6'},
            'WholeRows': {'scope': 'workbook', 'sheet': 'Sales Data', 'address': 'A2:F3'},
            'RelRef': {'scope': 'workbook', 'sheet': 'Sales Data', 'address': 'A2:B3'},
            'SingleCell': {'scope': 'workbook', 'sheet': "It's", 'address': 'B2'},
        },
        'unresolved': {'MultiArea': 'multiple areas', 'BadRef': 'invalid reference (#REF!)', 'Konst': 'not a single range reference (formula or constant)',
                       'ExtRef': 'external reference', 'FormulaName': 'not a single range reference (formula or constant)', 'Blank': 'empty after clipping to the used range'},
        'builtIn': ['_xlnm.Print_Area'],
        'grids': [{'sheet': 'Sales Data', 'range': 'A1:C5', 'cells': region}],
    }


# 5. mismatch.xlsx — openpyxl table whose column names differ from header cells.
def make_mismatch():
    name = 'mismatch.xlsx'
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'T'
    ws.append(['Alpha', 'Beta'])
    ws.append([1, 2])
    ws.append([3, 4])
    ws.add_table(Table(displayName='Mism', ref='A1:B3'))
    wb.save(p(name))
    rewrite(p(name), {'xl/tables/table1.xml': lambda b: b.replace(b'name="Alpha"', b'name="First"')})
    EXPECTED[name] = {'table': {'name': 'Mism', 'headers': ['First', 'Beta'], 'cellHeaders': ['Alpha', 'Beta'], 'rows': [[N(1), N(2)], [N(3), N(4)]]}}


# 6. spill.xlsx — dynamic array (cm) and a legacy CSE array formula.
def make_spill():
    name = 'spill.xlsx'
    wb = xlsxwriter.Workbook(p(name))
    ws = wb.add_worksheet('Spill')
    ws.write_dynamic_array_formula('B2:C4', '=SEQUENCE(3,2)', None, 1)
    for i, v in enumerate([2, 3, 4, 5, 6]):
        r, c = divmod(i + 1, 2)
        ws.write_number(1 + r, 1 + c, v)
    ws.write_array_formula('E1:E2', '{=A1:A2*2}', None, 0)
    ws.write_number(1, 4, 0)
    wb.close()
    EXPECTED[name] = {'spills': [{'sheet': 'Spill', 'address': 'B2:C4', 'rows': [[N(1), N(2)], [N(3), N(4)], [N(5), N(6)]]}]}


# 7. sparse.xlsx — openpyxl, cell at XFD1048576.
def make_sparse():
    name = 'sparse.xlsx'
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Sparse'
    ws['A1'] = 'start'
    ws['C3'] = 3
    ws['XFD1048576'] = 'end'
    wb.save(p(name))
    EXPECTED[name] = {'usedRange': 'A1:XFD1048576', 'grids': [{'sheet': 'Sparse', 'range': 'A1:C3', 'cells': {'A1': S('start'), 'C3': N(3)}},
                                                              {'sheet': 'Sparse', 'range': 'XFB1048575:XFD1048576', 'cells': {'XFD1048576': S('end')}}]}


# 8. macro.xlsm — dummy vbaProject.bin (never read by the adapter).
def make_macro():
    name = 'macro.xlsm'
    with tempfile.TemporaryDirectory() as tmp:
        vba = os.path.join(tmp, 'vbaProject.bin')
        with open(vba, 'wb') as f:
            f.write(b'NOT A REAL VBA PROJECT ' * 64)
        wb = xlsxwriter.Workbook(p(name))
        ws = wb.add_worksheet('Macro')
        ws.write_string(0, 0, 'm')
        ws.write_number(0, 1, 1)
        wb.add_vba_project(vba)
        wb.close()
    EXPECTED[name] = {'format': 'xlsm', 'grids': [{'sheet': 'Macro', 'range': 'A1:B1', 'cells': {'A1': S('m'), 'B1': N(1)}}]}


# 9. large.xlsx — enough rows for several 64 KiB chunks (cancellation tests).
def make_large():
    name = 'large.xlsx'
    wb = xlsxwriter.Workbook(p(name))
    ws = wb.add_worksheet('Large')
    ws.write_row(0, 0, ['i', 'double', 'mod'])
    n = 8000
    for i in range(n):
        ws.write_row(i + 1, 0, [i, i * 2, i % 7])
    wb.close()
    EXPECTED[name] = {'rows': n, 'usedRange': f'A1:C{n + 1}'}


# ---------------------------------------------------------------------------
# Hand-written OPC packages for features and defects libraries cannot emit.
MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
SHEET_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'
WB_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'
DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'


def raw_package(path, sheet_xml, sst=None, workbook_extra='', wb_ct=WB_CT, extra_parts=None, extra_overrides='',
                wb_rels_extra='', sheet_rels=None, omit=(), sheet_target='worksheets/sheet1.xml', styles=None):
    overrides = f'<Override PartName="/xl/workbook.xml" ContentType="{wb_ct}"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{SHEET_CT}"/>'
    rels = f'<Relationship Id="rId1" Type="{RNS}/worksheet" Target="{sheet_target}"/>'
    parts = {}
    if sst is not None:
        parts['xl/sharedStrings.xml'] = sst
        overrides += '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
        rels += f'<Relationship Id="rId2" Type="{RNS}/sharedStrings" Target="sharedStrings.xml"/>'
    if styles is not None:
        parts['xl/styles.xml'] = styles
        overrides += '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        rels += f'<Relationship Id="rId3" Type="{RNS}/styles" Target="styles.xml"/>'
    parts['[Content_Types].xml'] = (DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>' + overrides + extra_overrides + '</Types>')
    parts['_rels/.rels'] = (DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{RNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
    parts['xl/_rels/workbook.xml.rels'] = (DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + wb_rels_extra + '</Relationships>')
    parts['xl/workbook.xml'] = (DECL + f'<workbook xmlns="{MAIN}" xmlns:r="{RNS}"><sheets><sheet name="Raw" sheetId="1" r:id="rId1"/></sheets>{workbook_extra}</workbook>')
    parts['xl/worksheets/sheet1.xml'] = sheet_xml
    if sheet_rels is not None:
        parts['xl/worksheets/_rels/sheet1.xml.rels'] = sheet_rels
    parts.update(extra_parts or {})
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for k, v in parts.items():
            if k in omit:
                continue
            z.writestr(k, v if isinstance(v, bytes) else v.encode('utf-8'))


def sheet(rows_xml, extra=''):
    return DECL + f'<worksheet xmlns="{MAIN}" xmlns:r="{RNS}"><dimension ref="A1"/><sheetData>{rows_xml}</sheetData>{extra}</worksheet>'


def sst(*items):
    return DECL + f'<sst xmlns="{MAIN}">' + ''.join(items) + '</sst>'


ERRORS = ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#GETTING_DATA', '#SPILL!', '#CALC!', '#FIELD!', '#BLOCKED!', '#CONNECT!', '#BUSY!', '#UNKNOWN!', '#PYTHON!']


def make_raw():
    # raw-features.xlsx: all error values, uncached formulas, ISO 'd' cells,
    # rich/phonetic text, omitted r attributes, wrong <dimension>, style-only
    # cells, an external link and an external hyperlink relationship.
    err_row = ''.join(f'<c r="{a1(0, i)}" t="e"><f>X()</f><v>{e.replace("&", "&amp;")}</v></c>' for i, e in enumerate(ERRORS))
    rows = (
        f'<row r="1">{err_row}</row>'
        '<row r="2"><c r="A2"><f>1+1</f></c><c r="B2" t="str"><f>"x"</f></c><c r="C2" t="b"><f>TRUE</f></c><c r="D2" t="d"><v>2024-03-01T12:00:00</v></c><c r="E2" t="str"><f>""</f><v></v></c></row>'
        '<row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="C3" t="inlineStr"><is><r><t xml:space="preserve">in </t></r><r><rPr><b/></rPr><t>line</t></r><rPh sb="0" eb="1"><t>PH</t></rPh></is></c></row>'
        '<row><c><v>1</v></c><c><v>2</v></c><c r="E4"><v>5</v></c><c><v>6</v></c></row>'
        '<row r="6"><c r="B6" s="1"/><c r="C6" s="1"><v>45000</v></c></row>'
        '<row r="7" spans="1:30"><c r="Z7" s="1"/></row>'
    )
    styles = (DECL + f'<styleSheet xmlns="{MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d/m/yyyy;@"/></numFmts>'
              '<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>')
    ext_rels = (DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///C:/secret/other.xlsx" TargetMode="External"/></Relationships>')
    raw_package(
        p('raw-features.xlsx'), sheet(rows, '<hyperlinks><hyperlink ref="A1" r:id="rId9"/></hyperlinks>'),
        sst=sst('<si><t xml:space="preserve">  shared  </t></si>', '<si><r><t>Ri</t></r><r><rPr><i/></rPr><t>ch</t></r><rPh sb="0" eb="2"><t>IGNORED</t></rPh><phoneticPr fontId="1"/></si>'),
        styles=styles,
        workbook_extra='<externalReferences><externalReference r:id="rId4"/></externalReferences><definedNames><definedName name="Ext">[1]Sheet1!$A$1</definedName></definedNames>',
        wb_rels_extra=f'<Relationship Id="rId4" Type="{RNS}/externalLink" Target="externalLinks/externalLink1.xml"/>',
        extra_parts={'xl/externalLinks/externalLink1.xml': DECL + f'<externalLink xmlns="{MAIN}"><externalBook xmlns:r="{RNS}" r:id="rId1"/></externalLink>',
                     'xl/externalLinks/_rels/externalLink1.xml.rels': ext_rels},
        extra_overrides='<Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/>',
        sheet_rels=(DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid/x" TargetMode="External"/></Relationships>'))
    cells = {a1(0, i): E(e) for i, e in enumerate(ERRORS)}
    cells.update({'A2': UNC, 'B2': UNC, 'C2': UNC, 'D2': S('2024-03-01T12:00:00'), 'E2': S(''),
                  'A3': S('  shared  '), 'B3': S('Rich'), 'C3': S('in line'),
                  'A4': N(1), 'B4': N(2), 'E4': N(5), 'F4': N(6), 'C6': D(45000, 'date')})
    EXPECTED['raw-features.xlsx'] = {'usedRange': 'A1:P6', 'externalRelationships': 1, 'externalLinkParts': 1, 'isoDateCells': 1,
                                     'grids': [{'sheet': 'Raw', 'range': 'A1:P7', 'cells': cells}]}

    ok_row = '<row r="1"><c r="A1"><v>1</v></c></row>'
    bad = {
        'adv-doctype.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="s"><v>0</v></c></row>'),
                                 sst=DECL + '<!DOCTYPE sst [<!ENTITY x SYSTEM "file:///etc/passwd">]>' + f'<sst xmlns="{MAIN}"><si><t>&x;</t></si></sst>'),
        'adv-billion-laughs.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="s"><v>0</v></c></row>'),
                                        sst=DECL + '<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">'
                                        '<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">]>' + f'<sst xmlns="{MAIN}"><si><t>&lol3;</t></si></sst>'),
        'adv-entity.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="s"><v>0</v></c></row>'), sst=sst('<si><t>&nbsp;</t></si>')),
        'adv-deep.xlsx': dict(sheet_xml=sheet(ok_row, '<extLst>' + '<x:e xmlns:x="urn:x">' * 300 + '</x:e>' * 300 + '</extLst>')),
        'adv-attributes.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" ' + ' '.join(f'a{i}="1"' for i in range(70)) + '><v>1</v></c></row>')),
        'adv-utf8.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="inlineStr"><is><t>BAD</t></is></c></row>').encode('utf-8').replace(b'BAD', b'\xc3\x28\xff')),
        'adv-traversal.xlsx': dict(sheet_xml=sheet(ok_row), sheet_target='../../evil.xml'),
        'adv-absolute-target.xlsx': dict(sheet_xml=sheet(ok_row), sheet_target='file:///etc/passwd'),
        'adv-no-content-types.xlsx': dict(sheet_xml=sheet(ok_row), omit=('[Content_Types].xml',)),
        'adv-duplicate-cell.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1"><v>1</v></c><c r="A1"><v>2</v></c></row>')),
        'adv-decreasing-cell.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="B1"><v>1</v></c><c r="A1"><v>2</v></c></row>')),
        'adv-decreasing-row.xlsx': dict(sheet_xml=sheet('<row r="2"><c r="A2"><v>1</v></c></row><row r="1"><c r="A1"><v>2</v></c></row>')),
        'adv-sst-range.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="s"><v>5</v></c></row>'), sst=sst('<si><t>only</t></si>')),
        'adv-unknown-error.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="e"><v>#FOO!</v></c></row>')),
        'adv-bad-boolean.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1" t="b"><v>2</v></c></row>')),
        'adv-bad-number.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="A1"><v>1,5</v></c></row>')),
        'adv-pi.xlsx': dict(sheet_xml=sheet(ok_row).replace('<sheetData>', '<?evil x?><sheetData>')),
        'adv-template.xlsx': dict(sheet_xml=sheet(ok_row), wb_ct='application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml'),
        'adv-bad-ref.xlsx': dict(sheet_xml=sheet('<row r="1"><c r="XFE1"><v>1</v></c></row>')),
    }
    for fname, kw in bad.items():
        raw_package(p(fname), **kw)
    # Zip bomb: a 4 MiB highly repetitive worksheet (ratio far above 100:1).
    bomb = sheet(ok_row, '<extLst>' + '<!--' + ' ' * (4 * 1048576) + '-->' + '</extLst>')
    raw_package(p('adv-ratio.xlsx'), sheet_xml=bomb)
    EXPECTED['adversarial'] = sorted(list(bad) + ['adv-ratio.xlsx'])


def make_libreoffice():
    soffice = shutil.which('soffice') or shutil.which('libreoffice')
    if not soffice:
        print('soffice not found; skipping LibreOffice fixtures', file=sys.stderr)
        return
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, 'lo-source.xlsx')
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'LO'
        data = [['name', 'qty', 'ok'], ['alpha', 1.25, True], ['beta', -3, False], ['gamma', 0, True]]
        for row in data:
            ws.append(row)
        wb.save(src)
        env = dict(os.environ, HOME=tmp)
        for fmt, out in [('xlsx:Calc MS Excel 2007 XML', 'lo-roundtrip.xlsx'), ('xls:MS Excel 97', 'legacy-ole.xls')]:
            od = os.path.join(tmp, 'out')
            subprocess.run([soffice, '--headless', '--norestore', '--convert-to', fmt, '--outdir', od, src], check=True, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)
            produced = os.path.join(od, 'lo-source.' + fmt.split(':')[0])
            shutil.copyfile(produced, p(out))
    cells = {}
    for r, row in enumerate(data):
        for c, v in enumerate(row):
            cells[a1(r, c)] = B(v) if isinstance(v, bool) else N(v) if isinstance(v, (int, float)) else S(v)
    EXPECTED['lo-roundtrip.xlsx'] = {'grids': [{'sheet': 'LO', 'range': 'A1:C4', 'cells': cells}]}


if __name__ == '__main__':
    make_types(); make_1904(); make_inline(); make_tables(); make_mismatch(); make_spill()
    make_sparse(); make_macro(); make_large(); make_raw(); make_libreoffice()
    with open(p('expected.json'), 'w', encoding='utf-8') as f:
        json.dump(EXPECTED, f, ensure_ascii=True, indent=1, sort_keys=True)
    total = 0
    for name in sorted(os.listdir(OUT)):
        size = os.path.getsize(p(name))
        total += size
        assert size < 200 * 1024, name + ' exceeds 200 KB'
    assert total < 2 * 1024 * 1024, 'fixtures exceed 2 MB'
    print(f'wrote {len(os.listdir(OUT))} files, {total} bytes')
