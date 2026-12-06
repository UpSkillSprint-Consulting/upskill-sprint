"""Minimal independent inflater (after zlib's contrib/puff design) that permits
HDIST 31/32 as RFC 1951 3.2.7 syntax allows. Used only to confirm that the
bounded decoder's output for the HDIST>30 divergence cases is the correct
RFC decoding. Usage: python3 -I puff_permissive.py <corpus.bin> <diff_results.json>"""
import json, struct, sys, hashlib
LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258]
LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0]
DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577]
DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]
ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]
class S:
    def __init__(s, d): s.d = d; s.p = 0; s.b = 0; s.n = 0
    def bits(s, k):
        v = s.b
        while s.n < k:
            if s.p >= len(s.d): raise ValueError('eof')
            v |= s.d[s.p] << s.n; s.p += 1; s.n += 8
        s.b = v >> k; s.n -= k; return v & ((1 << k) - 1)
def build(lens):
    cnt = [0] * 16
    for l in lens: cnt[l] += 1
    cnt[0] = 0; sym = []; offs = [0] * 16
    for i in range(1, 15): offs[i + 1] = offs[i] + cnt[i]
    order = [0] * len(lens)
    for s_, l in enumerate(lens):
        if l: order[offs[l]] = s_; offs[l] += 1
    left = 1
    for i in range(1, 16):
        left = left * 2 - cnt[i]
        if left < 0: raise ValueError('over')
    return cnt, order, left
def decode(s, h):
    cnt, order, _ = h; code = first = index = 0
    for l in range(1, 16):
        code |= s.bits(1); c = cnt[l]
        if code - c < first: return order[index + (code - first)]
        index += c; first += c; first <<= 1; code <<= 1
    raise ValueError('bad code')
def inflate(d):
    s = S(d); out = bytearray()
    fixl = build([8] * 144 + [9] * 112 + [7] * 24 + [8] * 8); fixd = build([5] * 30)
    while True:
        last = s.bits(1); t = s.bits(2)
        if t == 0:
            s.b = 0; s.n = 0; n = d[s.p] | d[s.p + 1] << 8; nn = d[s.p + 2] | d[s.p + 3] << 8
            if n != (~nn & 0xffff): raise ValueError('stored')
            out += d[s.p + 4:s.p + 4 + n]; s.p += 4 + n
        elif t in (1, 2):
            if t == 1: L, D = fixl, fixd
            else:
                nl = s.bits(5) + 257; nd = s.bits(5) + 1; nc = s.bits(4) + 4
                if nl > 286 or nd > 32: raise ValueError('counts')
                cl = [0] * 19
                for i in range(nc): cl[ORDER[i]] = s.bits(3)
                ch = build(cl)
                if ch[2]: raise ValueError('cl incomplete')
                lens = []
                while len(lens) < nl + nd:
                    x = decode(s, ch)
                    if x < 16: lens.append(x)
                    else:
                        if x == 16:
                            if not lens: raise ValueError('rep');
                            v = lens[-1]; r = 3 + s.bits(2)
                        elif x == 17: v = 0; r = 3 + s.bits(3)
                        else: v = 0; r = 11 + s.bits(7)
                        if len(lens) + r > nl + nd: raise ValueError('overrun')
                        lens += [v] * r
                if not lens[256]: raise ValueError('eob')
                L = build(lens[:nl]); D = build(lens[nl:])
                if L[2] and not (sum(1 for x in lens[:nl] if x) == 1): raise ValueError('inc lit')
                dl = lens[nl:]
                if D[2] and not (sum(1 for x in dl if x) <= 1): raise ValueError('inc dist')
            while True:
                x = decode(s, L)
                if x < 256: out.append(x)
                elif x == 256: break
                else:
                    x -= 257
                    if x >= 29: raise ValueError('len sym')
                    ln = LB[x] + s.bits(LE[x]); ds = decode(s, D)
                    if ds >= 30: raise ValueError('dist sym')
                    dist = DB[ds] + s.bits(DE[ds])
                    if dist > len(out): raise ValueError('far')
                    for _ in range(ln): out.append(out[-dist])
        else: raise ValueError('type')
        if last: break
    if s.p != len(d): raise ValueError('trailing')
    return bytes(out)
if __name__ == '__main__':
    buf = open(sys.argv[1], 'rb').read(); res = json.load(open(sys.argv[2]))
    want = {x['id'] for x in res['divergences']}; off = 0; ok = bad = 0
    import zlib
    while off < len(buf):
        cid, cat, rok, rlen, olen = struct.unpack_from('<IBBII', buf, off + 4)
        dl = struct.unpack_from('<I', buf, off + 50)[0]; data = buf[off + 54:off + 54 + dl]; off += 54 + dl
        if rok and cid % 7 == 0:
            try: o = inflate(data); validated = hashlib.sha256(o).digest() == buf[off - dl - 54 + 18:off - dl - 54 + 50]
            except ValueError: validated = False
            S.v = getattr(S, 'v', [0, 0]); S.v[0 if validated else 1] += 1
        if cid in want:
            try:
                o = inflate(data)
                exp = [x for x in res['divergences'] if x['id'] == cid][0]
                if len(o) == exp['outLen'] and hashlib.sha256(o).hexdigest() == exp['outHash']: ok += 1
                else: bad += 1
            except ValueError as e:
                bad += 1; print('puff rejects', cid, e)
    print(json.dumps({'puff_vs_zlib_sample_agree_disagree': getattr(S, 'v', None), 'divergences_checked': len(want), 'puff_length_match': ok, 'mismatch_or_reject': bad}))
