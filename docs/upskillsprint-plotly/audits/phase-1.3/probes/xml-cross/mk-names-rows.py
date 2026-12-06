import sys, os, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mkxlsx import build, M, R
n = int(sys.argv[1]); names = int(sys.argv[2])
dn = ''.join(f'<definedName name="N{i}x">S!$A:$A</definedName>' for i in range(names))
path = build(f'xs-names{names}-rows{n}.xlsx', [('S', '__ROWS__', '')], defined_names=dn)
tmp = path + '.tmp'
with zipfile.ZipFile(path) as zi, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
    for it in zi.infolist():
        d = zi.read(it.filename)
        if it.filename == 'xl/worksheets/sheet1.xml':
            pre, post = d.decode().split('__ROWS__')
            with zo.open(it.filename, 'w') as f:
                f.write(pre.encode())
                for r in range(1, n + 1): f.write(f'<row r="{r}"><c r="A{r}"><v>{r}</v></c></row>'.encode())
                f.write(post.encode())
        else: zo.writestr(it.filename, d)
os.replace(tmp, path); print(path, os.path.getsize(path))
