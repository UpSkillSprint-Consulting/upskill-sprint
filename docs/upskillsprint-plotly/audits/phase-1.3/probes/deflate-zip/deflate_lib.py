"""Independent raw-DEFLATE bit-level encoder used to craft valid and invalid
streams for differential testing. Correctness is judged by zlib, not by this
module: whatever we emit is classified by zlib.decompressobj(-15)."""
import heapq, random

LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258]
LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0]
DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577]
DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]
ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]


class BW:
    def __init__(self):
        self.out = bytearray(); self.acc = 0; self.n = 0
    def bits(self, v, n):
        for i in range(n):
            self.acc |= ((v >> i) & 1) << self.n; self.n += 1
            if self.n == 8:
                self.out.append(self.acc); self.acc = 0; self.n = 0
    def huff(self, code, n):  # Huffman codes are MSB-first
        for i in range(n - 1, -1, -1):
            self.bits((code >> i) & 1, 1)
    def align(self):
        if self.n: self.bits(0, 8 - self.n)
    def bytes(self):
        b = bytearray(self.out)
        if self.n: b.append(self.acc)
        return bytes(b)


def canonical(lengths):
    mx = max(lengths) if lengths else 0
    counts = [0] * 16
    for l in lengths:
        if l: counts[l] += 1
    nxt = [0] * 16; code = 0
    for i in range(1, 16):
        code = (code + counts[i - 1]) << 1; nxt[i] = code
    codes = [0] * len(lengths)
    for s, l in enumerate(lengths):
        if l: codes[s] = nxt[l]; nxt[l] += 1
    return codes


def huffman_lengths(freqs, limit):
    """Length-limited Huffman by frequency flattening. Returns complete trees for
    >=2 used symbols; for one used symbol returns length 1 for it plus a dummy."""
    used = [i for i, f in enumerate(freqs) if f]
    lens = [0] * len(freqs)
    if not used:
        return lens
    if len(used) == 1:
        lens[used[0]] = 1
        other = 0 if used[0] != 0 else 1
        lens[other] = 1
        return lens
    add = 0
    while True:
        h = [(freqs[i] + add, i, (i,)) for i in used]
        heapq.heapify(h); depth = {i: 0 for i in used}; k = 10**9
        while len(h) > 1:
            a = heapq.heappop(h); b = heapq.heappop(h)
            for s in a[2] + b[2]: depth[s] += 1
            k += 1
            heapq.heappush(h, (a[0] + b[0], k, a[2] + b[2]))
        if max(depth.values()) <= limit:
            for i in used: lens[i] = depth[i]
            return lens
        add = add * 2 + 1


def len_code(L):
    if L == 258: return 285, 0, 0
    for i in range(28, -1, -1):
        if LB[i] <= L and i < 28:
            return 257 + i, L - LB[i], LE[i]
    raise ValueError(L)


def dist_code(D):
    for i in range(29, -1, -1):
        if DB[i] <= D:
            return i, D - DB[i], DE[i]
    raise ValueError(D)


def rle_lengths(lens):
    """Encode code lengths with 16/17/18 runs. Returns list of (sym, extra, nbits)."""
    out = []; i = 0; n = len(lens)
    while i < n:
        v = lens[i]; j = i
        while j < n and lens[j] == v: j += 1
        run = j - i
        if v == 0:
            while run >= 11:
                r = min(run, 138); out.append((18, r - 11, 7)); run -= r
            if run >= 3:
                out.append((17, run - 3, 3)); run = 0
            out += [(0, 0, 0)] * run
        else:
            out.append((v, 0, 0)); run -= 1
            while run >= 3:
                r = min(run, 6); out.append((16, r - 3, 2)); run -= r
            out += [(v, 0, 0)] * run
        i = j
    return out


def gen_symbols(rng, total, count, lit_alphabet=None, max_dist=32768, allow_bad=False):
    """Random literal/match sequence starting with `total` bytes already output."""
    syms = []
    for _ in range(count):
        if total == 0 or rng.random() < 0.45:
            b = rng.choice(lit_alphabet) if lit_alphabet else rng.randrange(256)
            syms.append(('lit', b)); total += 1
        else:
            L = rng.choice([3, 4, 10, 11, 18, 130, 227, 257, 258, rng.randint(3, 258), rng.randint(3, 20)])
            lim = min(total, max_dist)
            D = rng.choice([1, 2, 3, 7, 8, 9, lim, lim, rng.randint(1, lim), max(1, lim - 1), min(lim, 32768)])
            D = max(1, min(D, lim))
            syms.append(('match', L, D)); total += L
    return syms, total


class Enc:
    def __init__(self):
        self.bw = BW(); self.total = 0

    def stored(self, data, final, bad_nlen=False):
        bw = self.bw; bw.bits(final, 1); bw.bits(0, 2); bw.align()
        n = len(data); bw.bits(n, 16); bw.bits((n ^ 0xffff) ^ (1 if bad_nlen else 0), 16)
        for b in data: bw.bits(b, 8)
        self.total += n

    def fixed(self, syms, final, eob=True):
        bw = self.bw; bw.bits(final, 1); bw.bits(1, 2)
        lit = [8] * 144 + [9] * 112 + [7] * 24 + [8] * 8
        lc = canonical(lit); dl = [5] * 32; dc = canonical(dl)
        self._syms(syms, lit, lc, dl, dc)
        if eob: bw.huff(lc[256], lit[256])

    def _syms(self, syms, lit, lc, dl, dc):
        bw = self.bw
        for s in syms:
            if s[0] == 'lit':
                bw.huff(lc[s[1]], lit[s[1]]); self.total += 1
            elif s[0] == 'rawlit':  # arbitrary literal/length symbol id, no extras
                bw.huff(lc[s[1]], lit[s[1]])
            elif s[0] == 'rawlen':  # (rawlen, sym, extra, nbits, distsym, dextra, dbits)
                _, sym, ex, nb, ds, dex, dnb = s
                bw.huff(lc[sym], lit[sym]); bw.bits(ex, nb); bw.huff(dc[ds], dl[ds]); bw.bits(dex, dnb)
            else:
                _, L, D = s
                sym, ex, nb = len_code(L); bw.huff(lc[sym], lit[sym]); bw.bits(ex, nb)
                ds, dex, dnb = dist_code(D); bw.huff(dc[ds], dl[ds]); bw.bits(dex, dnb)
                self.total += L

    def dynamic(self, syms, final, lit=None, dist=None, cl_seq=None, cl_lens=None,
                hlit=None, hdist=None, hclen=None, eob=True):
        bw = self.bw
        if lit is None or dist is None:
            lf = [0] * 286; df = [0] * 30; lf[256] = 1
            for s in syms:
                if s[0] == 'lit': lf[s[1]] += 1
                elif s[0] == 'match':
                    lf[len_code(s[1])[0]] += 1; df[dist_code(s[2])[0]] += 1
            if lit is None: lit = huffman_lengths(lf, 15)
            if dist is None:
                dist = huffman_lengths(df, 15) if any(df) else [0]
        nl = len(lit); nd = len(dist)
        seq = cl_seq if cl_seq is not None else rle_lengths(list(lit) + list(dist))
        if cl_lens is None:
            cf = [0] * 19
            for s, _, _ in seq: cf[s] += 1
            cl_lens = huffman_lengths(cf, 7)
        if hclen is None:
            hclen = 4
            for k in range(19):
                if cl_lens[ORDER[k]]: hclen = max(hclen, k + 1)
        cc = canonical(cl_lens)
        bw.bits(final, 1); bw.bits(2, 2)
        bw.bits((hlit if hlit is not None else nl) - 257, 5)
        bw.bits((hdist if hdist is not None else nd) - 1, 5)
        bw.bits(hclen - 4, 4)
        for k in range(hclen): bw.bits(cl_lens[ORDER[k]], 3)
        for s, ex, nb in seq:
            bw.huff(cc[s], cl_lens[s]); bw.bits(ex, nb)
        lit2 = list(lit) + [0] * (288 - len(lit)); dist2 = list(dist) + [0] * (32 - len(dist))
        lc = canonical(lit2); dc = canonical(dist2)
        self._syms(syms, lit2, lc, dist2, dc)
        if eob: bw.huff(lc[256], lit2[256])
        return lit, dist

    def data(self):
        return self.bw.bytes()


def deep_tree(nsyms, required, rng, maxlen=15):
    """Complete tree with lengths 1,2,...,maxlen-1,maxlen,maxlen over random symbols."""
    lens = [0] * nsyms
    pool = [s for s in range(nsyms) if s != required]
    rng.shuffle(pool)
    chosen = [required] + pool[:maxlen]
    rng.shuffle(chosen)
    seq = list(range(1, maxlen)) + [maxlen, maxlen]
    for s, l in zip(chosen, seq): lens[s] = l
    return lens
