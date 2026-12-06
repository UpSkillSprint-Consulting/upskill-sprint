"""Generate the differential DEFLATE corpus.
Usage: python3 -I gen_deflate_corpus.py OUT_DIR [SEED]
Reference: Python zlib.decompressobj(-15); accept iff eof reached, no error and
no unused (trailing whole) bytes."""
import hashlib, json, os, random, struct, sys, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from deflate_lib import Enc, gen_symbols, deep_tree, huffman_lengths, rle_lengths, BW, len_code, dist_code

out_dir = sys.argv[1]; seed = int(sys.argv[2]) if len(sys.argv) > 2 else 20261205
rng = random.Random(seed)
os.makedirs(out_dir, exist_ok=True)
cats = []; catidx = {}
f = open(os.path.join(out_dir, 'corpus.bin'), 'wb')
stats = {}


def ref(data):
    d = zlib.decompressobj(-15)
    try:
        o = d.decompress(data) + d.flush()
    except zlib.error as e:
        return False, b'', str(e)
    if not d.eof: return False, o, 'not eof'
    if d.unused_data: return False, o, 'trailing'
    return True, o, ''


def add(cat, data, orig_len=None):
    if cat not in catidx: catidx[cat] = len(cats); cats.append(cat)
    ok, o, why = ref(data)
    st = stats.setdefault(cat, [0, 0]); st[0 if ok else 1] += 1
    if orig_len is None: orig_len = len(o)
    h = hashlib.sha256(o).digest()
    f.write(struct.pack('<4sIBBII', b'DCAS', add.n, catidx[cat], 1 if ok else 0, len(o), orig_len))
    f.write(h); f.write(struct.pack('<I', len(data))); f.write(data)
    add.n += 1
    return ok, o
add.n = 0


def source(kind, n):
    if kind == 'random': return rng.randbytes(n)
    if kind == 'zeros': return bytes(n)
    if kind == 'text':
        words = [b'steel', b'pipe', b'heat', b'charpy', b' ', b'\n', b'<c r="A1">', b'</c>', b'1234', b'0.5']
        out = bytearray()
        while len(out) < n: out += rng.choice(words)
        return bytes(out[:n])
    if kind == 'lowent': return bytes(rng.choice(b'ab') for _ in range(n))
    if kind == 'periodic':
        p = rng.choice([1, 2, 3, 7, 255, 256, 257, 4096, 32767, 32768, 32769])
        unit = rng.randbytes(p); return (unit * (n // p + 1))[:n]
    if kind == 'mixed':
        out = bytearray()
        while len(out) < n:
            k = rng.choice(['random', 'zeros', 'text', 'periodic'])
            out += source(k, rng.randint(1, 40000))
        return bytes(out[:n])
    if kind == 'longrep':  # repeats exactly at 32 KiB distance (history wrap)
        base = rng.randbytes(32768); out = bytearray(base)
        while len(out) < n: out += out[-32768:-32768 + rng.randint(1, 1000)] if rng.random() < 0.7 else rng.randbytes(50)
        return bytes(out[:n])
    raise ValueError(kind)

valid_streams = []
# ---- A: zlib-produced streams across levels, strategies, windows, memLevels
STRATS = [zlib.Z_DEFAULT_STRATEGY, zlib.Z_FILTERED, zlib.Z_HUFFMAN_ONLY, zlib.Z_RLE, zlib.Z_FIXED]
sizes = [0, 1, 2, 3, 257, 258, 259, 32767, 32768, 32769, 65535, 65536, 65537, 131072, 131073, 200000]
kinds = ['random', 'zeros', 'text', 'lowent', 'periodic', 'mixed', 'longrep']
for kind in kinds:
    for n in sizes:
        src = source(kind, n)
        for lvl in range(10):
            for st in STRATS:
                if n > 70000 and rng.random() < 0.75: continue  # keep runtime manageable
                wb = -15 if rng.random() < 0.8 else -rng.randint(9, 15)
                c = zlib.compressobj(lvl, zlib.DEFLATED, wb, rng.randint(1, 9), st)
                # Occasionally inject flushes to create empty stored/sync blocks
                if rng.random() < 0.2 and n > 10:
                    parts = []; k = 0
                    while k < n:
                        step = rng.randint(1, max(1, n // 3)); parts.append(c.compress(src[k:k + step]))
                        parts.append(c.flush(rng.choice([zlib.Z_SYNC_FLUSH, zlib.Z_FULL_FLUSH, zlib.Z_PARTIAL_FLUSH, zlib.Z_BLOCK]) if hasattr(zlib, 'Z_BLOCK') else c.flush(zlib.Z_SYNC_FLUSH)))
                        k += step
                    data = b''.join(parts) + c.flush()
                else:
                    data = c.compress(src) + c.flush()
                ok, o = add('A_zlib_valid', data)
                assert ok and o == src
                if len(data) < 60000: valid_streams.append(data)

# ---- B: crafted valid multi-block streams (stored/fixed/dynamic, deep trees, overlaps)
for i in range(1500):
    e = Enc(); nb = rng.randint(1, 6)
    for b in range(nb):
        final = 1 if b == nb - 1 else 0
        t = rng.choice(['stored', 'fixed', 'dyn', 'dyn', 'deep', 'single'])
        cnt = rng.choice([0, 1, 5, 50, 400, 3000])
        if t == 'stored':
            e.stored(rng.randbytes(rng.choice([0, 1, 100, 65535, rng.randint(0, 70000) % 65536])), final)
        elif t == 'fixed':
            syms, _ = gen_symbols(rng, e.total, cnt); e.fixed(syms, final)
        elif t == 'dyn':
            syms, _ = gen_symbols(rng, e.total, cnt, lit_alphabet=rng.sample(range(256), rng.randint(1, 256))); e.dynamic(syms, final)
        elif t == 'deep':
            lit = deep_tree(286, 256, rng); dist = deep_tree(30, rng.randrange(30), rng)
            usable = [s for s in range(256) if lit[s]]
            syms = []
            tot = e.total
            for _ in range(cnt):
                if usable and (tot == 0 or rng.random() < 0.5):
                    syms.append(('lit', rng.choice(usable))); tot += 1
                else:
                    lsyms = [s for s in range(257, 286) if lit[s]]; dsyms = [d for d in range(30) if dist[d]]
                    if not lsyms or tot == 0: continue
                    from deflate_lib import LB, LE, DB, DE
                    ls = rng.choice(lsyms); ds = rng.choice([d for d in dsyms if DB[d] <= min(tot, 32768)] or [None])
                    if ds is None: continue
                    ex = rng.randrange(1 << LE[ls - 257]) if LE[ls - 257] else 0
                    dmax = min(tot, 32768) - DB[ds]; dex = rng.randint(0, min(dmax, (1 << DE[ds]) - 1))
                    syms.append(('rawlen', ls, ex, LE[ls - 257], ds, dex, DE[ds])); tot += LB[ls - 257] + ex
            e.dynamic(syms, final, lit=lit, dist=dist); e.total = tot
        else:  # single-code distance tree / single literal tree
            if rng.random() < 0.5 or e.total == 0:
                lit = [0] * 257; lit[256] = 1; e.dynamic([], final, lit=lit, dist=[0] * rng.randint(1, 30))
            else:
                ds = rng.choice([d for d in range(30) if __import__('deflate_lib').DB[d] <= min(e.total, 32768)])
                dist = [0] * 30; dist[ds] = 1
                syms, _ = gen_symbols(rng, e.total, cnt)
                fixd = []
                from deflate_lib import DB, DE
                for s in syms:
                    if s[0] == 'match':
                        D = DB[ds]
                        if D <= min(e.total, 32768): fixd.append(('match', s[1], D))
                    else: fixd.append(s)
                # recompute total progression for distance validity
                tot = e.total; ok_syms = []
                for s in fixd:
                    if s[0] == 'match' and s[2] > min(tot, 32768): continue
                    ok_syms.append(s); tot += 1 if s[0] == 'lit' else s[1]
                lf = [0] * 286; lf[256] = 1
                for s in ok_syms:
                    lf[s[1] if s[0] == 'lit' else len_code(s[1])[0]] += 1
                e.dynamic(ok_syms, final, lit=huffman_lengths(lf, 15), dist=dist)
    data = e.data(); ok, o = add('B_crafted_multiblock', data)
    if ok and len(data) < 60000: valid_streams.append(data)

# ---- C: crafted invalid / edge variants
def simple_syms(total=0, n=30):
    return gen_symbols(rng, total, n)[0]

def lens_from(syms):
    lf = [0] * 286; df = [0] * 30; lf[256] = 1
    for s in syms:
        if s[0] == 'lit': lf[s[1]] += 1
        else: lf[len_code(s[1])[0]] += 1; df[dist_code(s[2])[0]] += 1
    return huffman_lengths(lf, 15), (huffman_lengths(df, 15) if any(df) else [0])

def prefix_stream():
    e = Enc(); e.stored(rng.randbytes(rng.choice([1, 100, 40000])), 0); return e

variants = []
def v(name):
    def deco(fn): variants.append((name, fn)); return fn
    return deco

@v('oversubscribed_lit')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); k = max(range(286), key=lambda i: lit[i]); lit[k] = max(1, lit[k] - 1); e.dynamic(s, 1, lit=lit, dist=dist)
@v('incomplete_lit')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); k = max(range(286), key=lambda i: lit[i]); lit[k] = min(15, lit[k] + 1); e.dynamic(s, 1, lit=lit, dist=dist)
@v('incomplete_dist_multi')
def _(e):
    s = [x for x in simple_syms(e.total, 60)]; lit, dist = lens_from(s); dist = dist + [0] * (30 - len(dist))
    k = max(range(30), key=lambda i: dist[i]);
    if sum(1 for d in dist if d) >= 2: dist[k] = min(15, dist[k] + 1)
    else: dist = [2, 2, 2] + [0] * 27
    e.dynamic(s, 1, lit=lit, dist=dist)
@v('oversubscribed_dist')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); dist = [1, 1, 1] + [0] * 27; e.dynamic([x for x in s if x[0] == 'lit'], 1, lit=lit, dist=dist)
@v('single_dist_code_used')
def _(e):
    if e.total == 0: e.stored(b'x' * 10, 0)
    dist = [0] * 30; dist[0] = 1; s = [('match', rng.randint(3, 258), 1)]; lit, _ = lens_from(s); e.dynamic(s, 1, lit=lit, dist=dist)
@v('single_dist_code_missing_bit')  # use code '1' of a one-code tree (unused codeword)
def _(e):
    if e.total == 0: e.stored(b'x' * 10, 0)
    dist = [0] * 30; dist[3] = 1
    lit, _ = lens_from([('match', 10, 4)])
    # encode with a forged dist tree where symbol 3 has code 1 by giving a dummy length-1 symbol 2
    forged = list(dist); forged[2] = 1
    e2 = e  # header uses the real one-code tree; body uses forged codes
    bw = e2.bw; from deflate_lib import canonical
    seq = rle_lengths(list(lit) + dist); cf = [0] * 19
    for sym, _, _ in seq: cf[sym] += 1
    cl = huffman_lengths(cf, 7); e2.dynamic([], 1, lit=lit, dist=dist, cl_seq=seq, cl_lens=cl, eob=False)
    lit2 = list(lit) + [0] * (288 - len(lit)); lc = canonical(lit2); ls, ex, nb = len_code(10)
    bw.huff(lc[ls], lit2[ls]); bw.bits(ex, nb); bw.bits(1, 1); bw.huff(lc[256], lit2[256])
@v('single_lit_code')
def _(e):
    lit = [0] * 257; lit[256] = 1; e.dynamic([], 1, lit=lit, dist=[0])
@v('empty_dist_tree_unused')
def _(e):
    s = [('lit', b) for b in rng.randbytes(20)]; lit, _ = lens_from(s); e.dynamic(s, 1, lit=lit, dist=[0] * rng.randint(1, 30))
@v('empty_dist_tree_used')
def _(e):
    if e.total == 0: e.stored(b'abc', 0)
    s = [('match', 5, 1)]; lit, _ = lens_from(s); seqlit = lit
    # encode match with a forged distance codeword since tree is empty
    from deflate_lib import canonical
    e.dynamic([], 1, lit=lit, dist=[0], eob=False); bw = e.bw
    lit2 = list(lit) + [0] * 2; lc = canonical(lit2); ls, ex, nb = len_code(5)
    bw.huff(lc[ls], lit2[ls]); bw.bits(ex, nb); bw.bits(0, 5); bw.huff(lc[256], lit2[256])
@v('cl_tree_oversubscribed')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); seq = rle_lengths(lit + dist); cf = [0] * 19
    for sym, _, _ in seq: cf[sym] += 1
    cl = huffman_lengths(cf, 7); used = [i for i in range(19) if cl[i]]; cl[used[0]] = max(1, cl[used[0]] - 1)
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq, cl_lens=cl)
@v('cl_tree_incomplete')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); seq = rle_lengths(lit + dist); cf = [0] * 19
    for sym, _, _ in seq: cf[sym] += 1
    cl = huffman_lengths(cf, 7); used = [i for i in range(19) if cl[i]]; k = max(used, key=lambda i: cl[i]); cl[k] = min(7, cl[k] + 1)
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq, cl_lens=cl)
@v('cl_tree_single_code')
def _(e):
    lit = [8] * 256 + [8] + [0] * 0; lit = lit[:257]
    # 257 lengths all 8 -> oversubscribed/irrelevant; header uses one cl symbol (8) of length 1
    cl = [0] * 19; cl[8] = 1; seq = [(8, 0, 0)] * 258
    e.dynamic([], 1, lit=lit, dist=[8], cl_seq=seq, cl_lens=cl, eob=False)
@v('repeat16_first')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); seq = [(16, 0, 2)] + rle_lengths(lit + dist)
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq)
@v('repeat16_overrun')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); dist = dist[:]; dist[-1] = dist[-1] or 1
    seq = rle_lengths(lit + dist) + [(16, 3, 2)]
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq)
@v('repeat17_overrun')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); seq = rle_lengths(lit + dist)[:-1] + [(17, 7, 3)]
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq)
@v('repeat18_overrun')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); seq = rle_lengths(lit + dist)[:-1] + [(18, 127, 7)]
    e.dynamic(s, 1, lit=lit, dist=dist, cl_seq=seq)
@v('repeat_across_lit_dist_boundary')  # legal per RFC 1951 3.2.7
def _(e):
    s = [('lit', 65)] * 4 + [('match', 3, 4)]; lit = [0] * 286; lit[65] = 2; lit[256] = 2; lit[257] = 2; lit[258] = 2
    dist = [0, 0, 0, 1, 1]  # zero run spans the literal/distance boundary
    # lengths tail: ... lit[285]=0 then dist; encode with run spanning boundary using 17/18
    e.dynamic(s, 1, lit=lit, dist=dist)
@v('hlit_287_288')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); lit = lit + [0] * rng.choice([1, 2]); e.dynamic(s, 1, lit=lit, dist=dist)
@v('hdist_31_32_unused')
def _(e):
    s = simple_syms(e.total); lit, dist = lens_from(s); dist = dist + [0] * (rng.choice([31, 32]) - len(dist)); e.dynamic(s, 1, lit=lit, dist=dist)
@v('hdist_32_with_30_31_lengths_unused')
def _(e):
    if e.total == 0: e.stored(b'abcd', 0)
    lit, _ = lens_from([('match', 3, 1)]); dist = [0] * 32; dist[0] = 2; dist[1] = 2; dist[30] = 2; dist[31] = 2
    e.dynamic([('match', 3, 1)], 1, lit=lit, dist=dist)
@v('dist_symbol_30_31_used')
def _(e):
    if e.total == 0: e.stored(b'abcd', 0)
    lit, _ = lens_from([('match', 3, 1)]); dist = [0] * 32; dist[0] = 2; dist[1] = 2; dist[30] = 2; dist[31] = 2
    sym = rng.choice([30, 31]); e.dynamic([('rawlen', 257, 0, 0, sym, 0, 0)], 1, lit=lit, dist=dist)
@v('lit_symbol_286_287_used')
def _(e):
    lit = [0] * 288; lit[65] = 2; lit[256] = 2; lit[286] = 2; lit[287] = 2
    e.dynamic([('lit', 65), ('rawlit', rng.choice([286, 287]))], 1, lit=lit, dist=[0])
@v('fixed_286_287_used')
def _(e):
    e.fixed([('rawlit', rng.choice([286, 287]))], 1)
@v('fixed_dist_30_31_used')
def _(e):
    if e.total == 0: e.stored(b'abcd', 0)
    e.fixed([('rawlen', 257, 0, 0, rng.choice([30, 31]), 0, 0)], 1)
@v('distance_beyond_output')
def _(e):
    t = e.total; D = t + rng.choice([1, 2, 100]); D = min(D, 32768)
    if D <= t: e.stored(b'', 1); return
    e.fixed([('match', rng.randint(3, 258), D)], 1)
@v('distance_32768_exact')
def _(e):
    if e.total < 32768: e.stored(rng.randbytes(40000), 0)
    e.fixed([('match', 258, 32768), ('match', 258, 32768 - 1)], 1)
@v('length284_extra31')
def _(e):
    if e.total == 0: e.stored(b'q', 0)
    e.fixed([('rawlen', 284, 31, 5, 0, 0, 0)], 1)
@v('missing_eob_code')
def _(e):
    s = [('lit', b) for b in rng.randbytes(10)]; lit, dist = lens_from(s); lit[256] = 0
    # repair completeness by giving another literal a length
    lit2 = huffman_lengths([1 if l else 0 for l in lit], 15); e.dynamic([], 1, lit=lit2, dist=dist, eob=False); e.bw.bits(0, 16)
@v('stored_nlen_mismatch')
def _(e):
    e.stored(rng.randbytes(rng.randint(0, 300)), 1, bad_nlen=True)
@v('reserved_btype3')
def _(e):
    e.bw.bits(1, 1); e.bw.bits(3, 2); e.bw.bits(0, 16)
@v('nonfinal_then_eof')
def _(e):
    e.fixed([('lit', 1)], 0)
@v('empty_stored_flood')
def _(e):
    for _ in range(rng.randint(1, 3000)): e.stored(b'', 0)
    e.stored(b'', 1)
@v('empty_fixed_flood')
def _(e):
    for _ in range(rng.randint(1, 5000)): e.fixed([], 0)
    e.fixed([], 1)
@v('overlap_copy_chain')
def _(e):
    if e.total == 0: e.stored(rng.randbytes(rng.randint(1, 8)), 0)
    syms = [('match', rng.randint(3, 258), rng.randint(1, min(e.total, 8))) for _ in range(rng.randint(1, 400))]
    e.fixed(syms, 1)

for name, fn in variants:
    for i in range(60):
        e = prefix_stream() if rng.random() < 0.5 else Enc()
        try:
            fn(e)
        except (ValueError, IndexError) as ex:
            continue
        add('C_' + name, e.data())

# ---- D: random dynamic headers followed by random bits
for i in range(2000):
    bw = BW(); bw.bits(1, 1); bw.bits(2, 2); bw.bits(rng.randrange(32), 5); bw.bits(rng.randrange(32), 5); hc = rng.randrange(16); bw.bits(hc, 4)
    for k in range(hc + 4): bw.bits(rng.randrange(8), 3)
    data = bw.bytes() + rng.randbytes(rng.choice([1, 8, 40, 200, 2000]))
    add('D_random_dynamic_header', data)

# ---- E: bit flips, byte mutations; F: truncations; G: trailing data
pool = [s for s in valid_streams if len(s) > 0]
for i in range(6000):
    s = bytearray(rng.choice(pool)); k = rng.randint(1, 4)
    for _ in range(k):
        p = rng.randrange(len(s))
        if rng.random() < 0.7: s[p] ^= 1 << rng.randrange(8)
        else: s[p] = rng.randrange(256)
    add('E_mutated', bytes(s))
for i in range(2500):
    s = rng.choice(pool); cut = rng.randrange(len(s))
    add('F_truncated', s[:cut])
for i in range(400):
    s = rng.choice(pool); add('G_trailing', s + rng.randbytes(rng.choice([1, 1, 2, 7, 100])))

f.close()
json.dump({'categories': cats, 'stats': stats, 'count': add.n, 'seed': seed, 'python_zlib': zlib.ZLIB_RUNTIME_VERSION},
          open(os.path.join(out_dir, 'corpus.json'), 'w'), indent=1)
print(json.dumps({'count': add.n, 'stats': stats}, indent=0))
