#!/usr/bin/env python3
"""XS structural fixtures: spills, tables, names, styles, relationships, package types."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mkxlsx import build, row, BASIC, R, P, CT, M

# Spill-route rebuild cost: N staggered full-width dynamic-array anchors.
def spills(n, name):
    data = ''.join(row(i, f'<c r="A{i}" cm="1"><f t="array" ref="A{i}:XFD1048576">SEQUENCE(9)</f><v>{i}</v></c>') for i in range(1, n + 1))
    build(name, [('S', data, '')])
spills(16, 'xs-spill-16.xlsx'); spills(64, 'xs-spill-64.xlsx'); spills(256, 'xs-spill-256.xlsx')

# Thousands of tables: each tiny, 1 column, on one sheet (all read by readTables).
def tables(n, name, dup_ids=False):
    rels = ''.join(f'<Relationship Id="t{i}" Type="{R}/table" Target="../tables/table{i}.xml"/>' for i in range(1, n + 1))
    ct = ''.join(f'<Override PartName="/xl/tables/table{i}.xml" ContentType="{CT}table+xml"/>' for i in range(1, n + 1))
    parts = {f'xl/tables/table{i}.xml': f'<table xmlns="{M}" id="{1 if dup_ids else i}" name="Tbl_{i}" displayName="Tbl_{i}" ref="A{2*i-1}:A{2*i}" headerRowCount="1"><tableColumns count="1"><tableColumn id="1" name="h{i}"/></tableColumns></table>' for i in range(1, n + 1)}
    data = ''.join(row(2*i-1, f'<c r="A{2*i-1}" t="inlineStr"><is><t>h{i}</t></is></c>') + row(2*i, f'<c r="A{2*i}"><v>{i}</v></c>') for i in range(1, n + 1))
    build(name, [('S', data, '')], sheet_rels={1: rels}, ct_extra=ct, extra_parts=parts)
tables(3, 'xs-tables-dupid.xlsx', dup_ids=True)
tables(5000, 'xs-tables-5000.xlsx')

# Defined names: scopes, hidden, built-ins, external refs, formulas, 3-D, bad scope, leading-zero scope dup.
names = ''.join([
 '<definedName name="Good">S!$A$1:$A$2</definedName>',
 '<definedName name="Hid" hidden="1">S!$A$1</definedName>',
 '<definedName name="_xlnm.Print_Area" localSheetId="0">S!$A$1:$B$2</definedName>',
 '<definedName name="Ext">[1]Sheet1!$A$1</definedName>',
 '<definedName name="Fx">INDIRECT("S!A1")</definedName>',
 '<definedName name="Web">WEBSERVICE("http://127.0.0.1:9/x")</definedName>',
 '<definedName name="Const">42</definedName>',
 '<definedName name="ThreeD">\'S:S2\'!$A$1</definedName>',
 '<definedName name="Multi">S!$A$1,S!$A$2</definedName>',
 '<definedName name="BadScope" localSheetId="9">S!$A$1</definedName>',
 '<definedName name="Loc" localSheetId="1">S!$A$1</definedName>',
 '<definedName name="Loc" localSheetId="01">S!$A$2</definedName>',
 '<definedName name="Col">S!$A:$A</definedName>',
 '<definedName name="Ref">#REF!</definedName>',
 '<definedName name="__proto__">S!$A$1</definedName>',
])
build('xs-names.xlsx', [('S', BASIC, ''), ('S2', BASIC, '')], defined_names=names)

# Styles bounds
fmts = ''.join(f'<numFmt numFmtId="{164+i}" formatCode="0.{i}"/>' for i in range(4097))
build('xs-numfmt-4097.xlsx', [('S', BASIC, '')], styles=f'<numFmts count="4097">{fmts}</numFmts><cellXfs count="1"><xf numFmtId="0"/></cellXfs>')
xfs = '<xf numFmtId="0"/>' * 131073
build('xs-xf-131073.xlsx', [('S', BASIC, '')], styles=f'<cellXfs>{xfs}</cellXfs>')
build('xs-style-oob.xlsx', [('S', row(1, '<c r="A1" s="5"><v>1</v></c>'), '')], styles='<cellXfs><xf numFmtId="0"/></cellXfs>')
build('xs-fmt-long.xlsx', [('S', BASIC, '')], styles='<numFmts><numFmt numFmtId="164" formatCode="' + 'y' * 256 + '"/></numFmts><cellXfs><xf numFmtId="164"/></cellXfs>')
build('xs-date-fmt.xlsx', [('S', row(1, '<c r="A1" s="1"><v>45000.5</v></c>'), '')], styles='<numFmts><numFmt numFmtId="164" formatCode="[$-409]yyyy\\-mm\\-dd hh:mm"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs>')

# Sparse / malicious dimension + far cell; merged cells
build('xs-dimension.xlsx', [('S', row(1, '<c r="A1"><v>1</v></c>'), '')],)
import zipfile
# inject dimension before sheetData
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fixtures')
def rewrite(name, part, fn):
    src = os.path.join(p, name); tmp = src + '.tmp'
    with zipfile.ZipFile(src) as zi, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
        for it in zi.infolist():
            d = zi.read(it.filename)
            if it.filename == part: d = fn(d.decode()).encode()
            zo.writestr(it.filename, d)
    os.replace(tmp, src)
rewrite('xs-dimension.xlsx', 'xl/worksheets/sheet1.xml', lambda s: s.replace('<sheetData>', '<dimension ref="A1:XFD1048576"/><sheetData>'))
build('xs-far-cells.xlsx', [('S', row(1, '<c r="A1"><v>1</v></c>') + row(1048576, '<c r="XFD1048576"><v>2</v></c>'), '')])
build('xs-merged.xlsx', [('S', row(1, '<c r="A1" t="inlineStr"><is><t>m</t></is></c><c r="B1"/>') + row(2, '<c r="A2"><v>1</v></c><c r="B2"><v>2</v></c>'), '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>')])

# Formulas vs cached values; formula text must never surface
fcells = (row(1, '<c r="A1"><f>WEBSERVICE("http://127.0.0.1:9/leak")</f><v>7</v></c>'
                 '<c r="B1" t="str"><f>"=cmd|\' /C calc\'!A0"</f><v>=cmd|\' /C calc\'!A0</v></c>'
                 '<c r="C1"><f>NOW()</f></c>'
                 '<c r="D1" t="e"><f>1/0</f><v>#DIV/0!</v></c>'))
build('xs-formulas.xlsx', [('S', fcells, '')])

# External relationships / links / OLE / ActiveX / macro sheet / connections parts present but must not be read
wb_rels_extra = (f'<Relationship Id="rX1" Type="{R}/externalLink" Target="externalLinks/externalLink1.xml"/>'
                 f'<Relationship Id="rX2" Type="{R}/hyperlink" Target="http://127.0.0.1:9/ext" TargetMode="External"/>'
                 f'<Relationship Id="rX3" Type="{R}/connections" Target="connections.xml"/>'
                 '<Relationship Id="rX4" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/>'
                 f'<Relationship Id="rX5" Type="http://schemas.microsoft.com/office/2006/relationships/xlMacrosheet" Target="macrosheets/sheet1.xml"/>')
extra = {
 'xl/externalLinks/externalLink1.xml': '<!DOCTYPE x SYSTEM "http://127.0.0.1:9/dtd"><externalLink/>',
 'xl/externalLinks/_rels/externalLink1.xml.rels': f'<Relationships xmlns="{P}"><Relationship Id="rId1" Type="{R}/externalLinkPath" Target="file:///etc/passwd" TargetMode="External"/></Relationships>',
 'xl/connections.xml': '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><connections>&e;</connections>',
 'xl/vbaProject.bin': b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + b'\0' * 504,
 'xl/macrosheets/sheet1.xml': '<!DOCTYPE x><xm:macrosheet/>',
 'xl/embeddings/oleObject1.bin': b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + b'\0' * 504,
 'xl/activeX/activeX1.xml': '<!DOCTYPE x><ax/>',
}
build('xs-external.xlsm', [('S', BASIC, ''), ], wb_rels_extra=wb_rels_extra, extra_parts=extra,
      wb_ct='application/vnd.ms-excel.sheet.macroEnabled.main+xml',
      wb_extra='', defined_names='<definedName name="L">[1]Sheet1!$A$1</definedName>')
# also a macro sheet listed in <sheets>
build('xs-macrosheet.xlsm', [('S', BASIC, '')], wb_ct='application/vnd.ms-excel.sheet.macroEnabled.main+xml',
      wb_rels_extra='<Relationship Id="rM" Type="http://schemas.microsoft.com/office/2006/relationships/xlMacrosheet" Target="macrosheets/sheet1.xml"/>',
      extra_parts={'xl/macrosheets/sheet1.xml': '<!DOCTYPE x><x/>'})
rewrite('xs-macrosheet.xlsm', 'xl/workbook.xml', lambda s: s.replace('</sheets>', '<sheet name="Macro1" sheetId="9" r:id="rM"/></sheets>'))

# Package types
for nm, ct in [('xs-xltx.xlsx', CT + 'template.main+xml'), ('xs-xltm.xlsx', 'application/vnd.ms-excel.template.macroEnabled.main+xml'),
               ('xs-xlam.xlsx', 'application/vnd.ms-excel.addin.macroEnabled.main+xml'), ('xs-xlsb.xlsx', 'application/vnd.ms-excel.sheet.binary.macroEnabled.main')]:
    build(nm, [('S', BASIC, '')], wb_ct=ct)
build('xs-xlsm-as-xlsx.xlsx', [('S', BASIC, '')], wb_ct='application/vnd.ms-excel.sheet.macroEnabled.main+xml')

# Relationship target normalisation
def wb_target(name, target, mode=''):
    build(name, [('S', BASIC, '')])
    rewrite(name, 'xl/_rels/workbook.xml.rels', lambda s: s.replace('Target="worksheets/sheet1.xml"', f'Target="{target}"{mode}'))
wb_target('xs-rel-dotdot.xlsx', '../../../etc/passwd')
wb_target('xs-rel-abs.xlsx', '/xl/worksheets/sheet1.xml')
wb_target('xs-rel-dot.xlsx', './worksheets/../worksheets/sheet1.xml')
wb_target('xs-rel-pct.xlsx', 'worksheets/sheet%31.xml')
wb_target('xs-rel-backslash.xlsx', 'worksheets\\sheet1.xml')
wb_target('xs-rel-scheme.xlsx', 'file:///etc/passwd')
wb_target('xs-rel-external-sheet.xlsx', 'http://127.0.0.1:9/sheet.xml', ' TargetMode="External"')
wb_target('xs-rel-case.xlsx', 'WORKSHEETS/SHEET1.XML')
# Unknown/unsafe target on an unused relationship (hyperlink, Internal) -> whole workbook rejected?
build('xs-rel-unused-unsafe.xlsx', [('S', BASIC, '')], wb_rels_extra=f'<Relationship Id="rZ" Type="urn:custom" Target="a%20b.xml"/>')

# Shared strings bounds
build('xs-sst-oob.xlsx', [('S', row(1, '<c r="A1" t="s"><v>1</v></c>'), '')], sst='<si><t>a</t></si>')
build('xs-sst-neg.xlsx', [('S', row(1, '<c r="A1" t="s"><v>-1</v></c>'), '')], sst='<si><t>a</t></si>')
build('xs-sst-phonetic.xlsx', [('S', row(1, '<c r="A1" t="s"><v>0</v></c>'), '')], sst='<si><r><t>漢</t></r><rPh sb="0" eb="1"><t>かん</t></rPh></si>')
build('xs-xescape.xlsx', [('S', row(1, '<c r="A1" t="inlineStr"><is><t>a_x0000_b_x001B_c_xD800_</t></is></c>'), '')])
print('ok')
# low-compressibility cellXfs over the 131,072 cap (random numFmtId values)
import random
random.seed(3)
xfs2 = ''.join(f'<xf numFmtId="{random.randint(0,999999)}" fontId="{random.randint(0,999999)}"/>' for _ in range(131073))
build('xs-xf-131073-rand.xlsx', [('S', BASIC, '')], styles=f'<cellXfs>{xfs2}</cellXfs>')
xfs3 = ''.join(f'<xf numFmtId="{random.randint(0,999999)}" fontId="{random.randint(0,999999)}"/>' for _ in range(131072))
build('xs-xf-131072-rand.xlsx', [('S', BASIC, '')], styles=f'<cellXfs>{xfs3}</cellXfs>')
print('xf ok')
