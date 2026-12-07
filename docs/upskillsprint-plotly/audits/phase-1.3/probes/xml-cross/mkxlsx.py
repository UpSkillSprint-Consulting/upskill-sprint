#!/usr/bin/env python3
"""XS probe fixture builder: crafted OOXML workbooks (hand-written XML, zipfile)."""
import os, sys, zipfile
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fixtures')
os.makedirs(OUT, exist_ok=True)
M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
P = 'http://schemas.openxmlformats.org/package/2006/relationships'
CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'

def build(name, sheets, *, wb_extra='', wb_rels_extra='', ct_extra='', extra_parts=None, sst=None, styles=None,
          sheet_rels=None, wb_ct=CT + 'sheet.main+xml', defined_names='', compress=zipfile.ZIP_DEFLATED):
    """sheets: list of (name, sheetData_inner_xml, after_sheetData_xml)."""
    parts = {}
    ov = ''.join(f'<Override PartName="/xl/worksheets/sheet{i+1}.xml" ContentType="{CT}worksheet+xml"/>' for i in range(len(sheets)))
    if sst is not None: ov += f'<Override PartName="/xl/sharedStrings.xml" ContentType="{CT}sharedStrings+xml"/>'
    if styles is not None: ov += f'<Override PartName="/xl/styles.xml" ContentType="{CT}styles+xml"/>'
    parts['[Content_Types].xml'] = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        f'<Override PartName="/xl/workbook.xml" ContentType="{wb_ct}"/>{ov}{ct_extra}</Types>')
    parts['_rels/.rels'] = f'<Relationships xmlns="{P}"><Relationship Id="rId1" Type="{R}/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    rels = ''.join(f'<Relationship Id="rId{i+1}" Type="{R}/worksheet" Target="worksheets/sheet{i+1}.xml"/>' for i in range(len(sheets)))
    if sst is not None: rels += f'<Relationship Id="rSst" Type="{R}/sharedStrings" Target="sharedStrings.xml"/>'
    if styles is not None: rels += f'<Relationship Id="rSty" Type="{R}/styles" Target="styles.xml"/>'
    parts['xl/_rels/workbook.xml.rels'] = f'<Relationships xmlns="{P}">{rels}{wb_rels_extra}</Relationships>'
    sh = ''.join(f'<sheet name="{n}" sheetId="{i+1}" r:id="rId{i+1}"/>' for i, (n, *_ ) in enumerate(sheets))
    dn = f'<definedNames>{defined_names}</definedNames>' if defined_names else ''
    parts['xl/workbook.xml'] = f'<workbook xmlns="{M}" xmlns:r="{R}">{wb_extra}<sheets>{sh}</sheets>{dn}</workbook>'
    for i, (n, data, after) in enumerate(sheets):
        parts[f'xl/worksheets/sheet{i+1}.xml'] = f'<worksheet xmlns="{M}" xmlns:r="{R}"><sheetData>{data}</sheetData>{after}</worksheet>'
    if sst is not None: parts['xl/sharedStrings.xml'] = f'<sst xmlns="{M}">{sst}</sst>'
    if styles is not None: parts['xl/styles.xml'] = f'<styleSheet xmlns="{M}">{styles}</styleSheet>'
    for k, v in (sheet_rels or {}).items(): parts[f'xl/worksheets/_rels/sheet{k}.xml.rels'] = f'<Relationships xmlns="{P}">{v}</Relationships>'
    for k, v in (extra_parts or {}).items(): parts[k] = v
    path = os.path.join(OUT, name)
    with zipfile.ZipFile(path, 'w', compress) as z:
        for k, v in parts.items(): z.writestr(k, v if isinstance(v, bytes) else v.encode('utf-8'))
    return path

def row(r, cells): return f'<row r="{r}">{cells}</row>'
BASIC = row(1, '<c r="A1" t="inlineStr"><is><t>h</t></is></c>') + row(2, '<c r="A2"><v>1</v></c>')

if __name__ == '__main__':
    # 1 shared-string run amplification: one <si> with many runs, total >> 32,767 chars
    import random
    random.seed(7)
    def blob(k=60000):
        return ''.join(random.choice('BCDEFGHIJKLMNOPQRSTUVWXYZ') if random.random() < 0.006 else 'A' for _ in range(k))
    BL = [blob() for _ in range(64)]
    run = None
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 1500  # 1500*60000 = 90M chars
    with zipfile.ZipFile(os.path.join(OUT, 'xs-sst-runs.xlsx'), 'w', zipfile.ZIP_DEFLATED) as z:
        pass
    path = os.path.join(OUT, 'xs-sst-runs.xlsx')
    # write streaming to avoid building huge python string twice
    import io
    parts = {}
    build('xs-sst-runs.xlsx', [('S', row(1, '<c r="A1" t="s"><v>0</v></c>'), '')], sst='__SST__')
    # rewrite sharedStrings with streaming
    tmp = path + '.tmp'
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename == 'xl/sharedStrings.xml':
                with zout.open('xl/sharedStrings.xml', 'w', force_zip64=False) as f:
                    f.write(f'<sst xmlns="{M}"><si>'.encode())
                    for i in range(n): f.write(('<r><t>' + BL[i % 64] + '</t></r>').encode())
                    f.write(b'</si></sst>')
            else:
                zout.writestr(item, zin.read(item.filename))
    os.replace(tmp, path)
    # 2 inline-string run amplification in a worksheet cell
    cell = '<c r="A1" t="inlineStr"><is>' + ''.join('<r><t>' + BL[i % 64] + '</t></r>' for i in range(n)) + '</is></c>'
    build('xs-inline-runs.xlsx', [('S', row(1, cell), '')])
    # 2b <v> split by child elements
    cellv = '<c r="A1" t="str"><v>' + ''.join(BL[i % 64] + '<x/>' for i in range(n)) + '</v></c>'
    build('xs-v-children.xlsx', [('S', row(1, cellv), '')])
    print('ok', n)
