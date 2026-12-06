"""Emit byte-aligned repeatable adversarial DEFLATE block units.
Usage: python3 -I gen_adversarial.py OUT_DIR
Writes:
  dyn_deep_unit.bin   one non-final dynamic block (15-bit lit + 15-bit dist trees, EOB only), whole bytes
  dyn_deep_final.bin  the same block with BFINAL=1 (whole bytes)
  match1_unit.bin     8 fixed-Huffman matches (len 258, dist 1) = 13 bytes, no block header
  match7_unit.bin     8 fixed matches (len 258, dist 7)
  match258_unit.bin   8 fixed matches (len 258, dist 258)
  fixed_eob.bin       fixed EOB code (7 zero bits) + final empty fixed block helpers in JSON
"""
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from deflate_lib import Enc, BW, canonical, rle_lengths, huffman_lengths, ORDER, len_code, dist_code
out = sys.argv[1]; os.makedirs(out, exist_ok=True); rng = random.Random(7)

def deep(n, req):
    lens = [0] * n; pool = [s for s in range(n) if s != req]; rng.shuffle(pool); syms = [req] + pool[:15]
    for s, l in zip(syms, list(range(1, 15)) + [15, 15]): lens[s] = l
    return lens

info = {}
for attempt in range(5000):
  lit = deep(286, 256); dist = deep(30, 0)
  info = {}
  try:
   for final in (0, 1):
    for hclen in range(4, 20):
        e = Enc(); seq = rle_lengths(lit + dist); cf = [0] * 19
        for s, _, _ in seq: cf[s] += 1
        cl = huffman_lengths(cf, 7)
        need = max(k + 1 for k in range(19) if cl[ORDER[k]])
        if hclen < need: continue
        e.dynamic([], final, lit=lit, dist=dist, cl_seq=seq, cl_lens=cl, hclen=hclen)
        if e.bw.n == 0:
            open(os.path.join(out, 'dyn_deep_%s.bin' % ('final' if final else 'unit')), 'wb').write(e.data())
            info['dyn_deep_%d' % final] = {'hclen': hclen, 'bytes': len(e.data())}
            break
    else:
        raise KeyError('unaligned')
   break
  except KeyError:
   continue
else:
  raise SystemExit('no byte-aligned variant')

def matches(D):
    e = Enc(); bw = e.bw
    lit = [8] * 144 + [9] * 112 + [7] * 24 + [8] * 8; lc = canonical(lit); dl = [5] * 32; dc = canonical(dl)
    n = 0
    while True:
        s, ex, nb = len_code(258); bw.huff(lc[s], lit[s]); bw.bits(ex, nb)
        ds, dex, dnb = dist_code(D); bw.huff(dc[ds], dl[ds]); bw.bits(dex, dnb); n += 1
        if bw.n == 0: break
    return e.data(), n
for D in (1, 7, 258):
    data, n = matches(D)
    open(os.path.join(out, 'match%d_unit.bin' % D), 'wb').write(data); info['match%d' % D] = {'bytes': len(data), 'matches': n}
json.dump(info, open(os.path.join(out, 'units.json'), 'w'), indent=1); print(info)
