import sys, os, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mkxlsx import build, BASIC
random.seed(5)
# workbook.xml padded with ~800k random-named empty elements (just under the 8 MiB metadata part cap)
pad = ''.join(f'<z{random.randint(0,99999999)}/>' for _ in range(690000))
build('xs-wb-nodes.xlsx', [('S', BASIC, '')], wb_extra=f'<extLst>{pad}</extLst>')
print(len(pad))
