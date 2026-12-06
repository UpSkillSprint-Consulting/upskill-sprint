"""Craft ZIP archives for container qualification (raw byte construction plus
zipfile). Usage: python3 -I gen_zip_corpus.py OUT_DIR
Writes OUT_DIR/<case>.zip and OUT_DIR/manifest.json with
  expect: 'accept' (inspect ok and every file entry reads with exact content),
          'reject' (inspect or some read must fail with INVALID_ZIP / DATASET_LIMIT),
          'info'   (observational; behavior recorded, no pass/fail requirement)."""
import io, json, os, struct, sys, zipfile, zlib, unicodedata, random
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
manifest = {}
MiB = 1 << 20


def raw_deflate(b, level=6):
    c = zlib.compressobj(level, zlib.DEFLATED, -15); return c.compress(b) + c.flush()


def E(name, data=b'abc', method=0, **kw):
    d = dict(name=name if isinstance(name, bytes) else name.encode('utf-8'), data=data, method=method)
    if isinstance(name, str) and any(ord(ch) > 127 for ch in name): d['flags'] = 0x800
    d.update(kw); return d


def build(entries, prepend=b'', append=b'', comment=b'', gap_after=None, eocd=None, cd_extra=b'', order=None, shared_local=None):
    body = bytearray(prepend); cds = []
    for i, e in enumerate(entries):
        data = e['data']; method = e['method']
        comp = e.get('comp', raw_deflate(data) if method == 8 else data)
        crc = e.get('crc', zlib.crc32(data)); flags = e.get('flags', 0) | e.get('addflags', 0)
        csize = e.get('csize', len(comp)); usize = e.get('usize', len(data))
        lname = e.get('lname', e['name']); lx = e.get('lextra', b''); cx = e.get('cextra', b'')
        lflags = e.get('lflags', flags); lmethod = e.get('lmethod', method)
        desc = e.get('desc')  # None | 'sig' | 'nosig' | bytes
        lcrc, lcs, lus = e.get('lcrc', crc), e.get('lcsize', csize), e.get('lusize', usize)
        if flags & 8 and 'lcrc' not in e: lcrc = lcs = lus = 0
        off = e.get('offset', len(body))
        if shared_local is not None and i in shared_local:
            off = cds[shared_local[i]][1]
        else:
            body += struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, lflags, lmethod, 0, 0x21, lcrc, lcs, lus, len(lname), len(lx)) + lname + lx + comp
            if desc == 'sig': body += struct.pack('<IIII', 0x08074b50, crc, csize, usize)
            elif desc == 'nosig': body += struct.pack('<III', crc, csize, usize)
            elif isinstance(desc, bytes): body += desc
        if gap_after is not None and i == gap_after: body += b'HIDDEN-PAYLOAD'
        cname = e['name']; ccomment = e.get('ccomment', b'')
        cd = struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, e.get('madeby', 0x31e), 20, flags, method, 0, 0x21, crc, csize, usize,
                         len(cname), len(cx), e.get('ccl', len(ccomment)), e.get('disk', 0), 0, e.get('attr', 0), off) + cname + cx + ccomment
        cds.append((cd, off))
    if order: cds = [cds[i] for i in order]
    cdstart = len(body); cdb = b''.join(c for c, _ in cds) + cd_extra
    n = len(entries) if shared_local is None else len(entries)
    ev = dict(disk=0, cddisk=0, ndisk=len(cds), ntot=len(cds), size=len(cdb), start=cdstart, clen=len(comment))
    if eocd: ev.update(eocd)
    ecd = struct.pack('<IHHHHIIH', 0x06054b50, ev['disk'], ev['cddisk'], ev['ndisk'], ev['ntot'], ev['size'], ev['start'], ev['clen'])
    return bytes(body) + cdb + ecd + comment + append


def case(name, data, expect, req, note=''):
    open(os.path.join(out, name + '.zip'), 'wb').write(data)
    manifest[name] = {'expect': expect, 'req': req, 'note': note}

ok = [E('xl/workbook.xml', b'<workbook/>' * 50, 8), E('xl/worksheets/sheet1.xml', b'<sheet/>' * 100, 0)]
case('baseline_valid', build(ok), 'accept', 'baseline')
case('baseline_dir_entry', build([E('xl/', b'', 0, attr=0x41ed0010), *ok]), 'accept', 'baseline')
# zipfile-produced archives
for comp in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
    for lvl in (None, 1, 9):
        bio = io.BytesIO()
        with zipfile.ZipFile(bio, 'w', comp, compresslevel=lvl) as z:
            z.writestr('[Content_Types].xml', b'<Types/>'); z.writestr('xl/workbook.xml', os.urandom(5000) + b'x' * 70000); z.writestr('xl/empty.xml', b'')
        case(f'zipfile_{comp}_{lvl}', bio.getvalue(), 'accept', 'baseline')
bio = io.BytesIO()
with zipfile.ZipFile(bio, 'w', zipfile.ZIP_DEFLATED) as z:
    with z.open('xl/stream.xml', 'w', force_zip64=False) as f: f.write(b'stream' * 9000)
case('zipfile_streamed_descriptor', bio.getvalue(), 'accept', 'data descriptors', 'zipfile streaming write (bit 3)')
bio = io.BytesIO()
with zipfile.ZipFile(bio, 'w', zipfile.ZIP_DEFLATED) as z:
    with z.open('big.xml', 'w', force_zip64=True) as f: f.write(b'z' * 1000)
case('zipfile_force_zip64', bio.getvalue(), 'reject', 'ZIP64')

# --- local vs central consistency
d = b'hello world' * 20
case('lc_name_mismatch', build([E('a.xml', d, lname=b'b.xml')]), 'reject', 'local/central name')
case('lc_name_case_mismatch', build([E('a.xml', d, lname=b'A.xml')]), 'reject', 'local/central name')
case('lc_name_len_mismatch', build([E('a.xml', d, lname=b'a.xmll')]), 'reject', 'local/central name')
case('lc_csize_mismatch', build([E('a.xml', d, 8, lcsize=5)]), 'reject', 'local/central sizes')
case('lc_usize_mismatch', build([E('a.xml', d, 8, lusize=5)]), 'reject', 'local/central sizes')
case('lc_crc_mismatch', build([E('a.xml', d, 8, lcrc=1)]), 'reject', 'local/central CRC')
case('lc_method_mismatch', build([E('a.xml', d, 8, lmethod=0)]), 'reject', 'local/central method')
case('lc_flags_mismatch_utf8', build([E('a.xml', d, 8, lflags=0x800)]), 'reject', 'local/central flags')
case('lc_flags_mismatch_desc', build([E('a.xml', d, 8, lflags=8)]), 'reject', 'local/central flags')
case('crc_wrong_both', build([E('a.xml', d, 8, crc=0x12345678)]), 'reject', 'CRC validation', 'consistent but wrong CRC; must fail on read')
case('crc_wrong_both_stored', build([E('a.xml', d, 0, crc=0x12345678)]), 'reject', 'CRC validation')
case('declared_usize_smaller', build([E('a.xml', d, 8, usize=len(d) - 1)]), 'reject', 'expansion beyond declared size')
case('declared_usize_larger', build([E('a.xml', d, 8, usize=len(d) + 1)]), 'reject', 'expansion beyond declared size')
bomb = b'\0' * (5 * MiB)
case('actual_expansion_far_beyond_declared', build([E('a.xml', bomb, 8, usize=1000, crc=zlib.crc32(bomb[:1000]))]), 'reject', 'expansion beyond declared size')
case('stored_csize_ne_usize', build([E('a.xml', d, 0, usize=len(d) + 5)]), 'reject', 'local/central sizes')

# --- entry counts
case('count_eocd_less_than_cd', build(ok, eocd=dict(ndisk=1, ntot=1)), 'reject', 'entry counts')
case('count_eocd_more_than_cd', build(ok, eocd=dict(ndisk=3, ntot=3)), 'reject', 'entry counts')
case('count_disk_vs_total_mismatch', build(ok, eocd=dict(ndisk=1)), 'reject', 'entry counts')
case('count_zero', build([], eocd=dict(ndisk=0, ntot=0)), 'reject', 'entry counts')
case('count_ffff', build(ok, eocd=dict(ndisk=0xffff, ntot=0xffff)), 'reject', 'ZIP64')
many = [E('d/%05d' % i, b'', 0) for i in range(10000)]
case('entries_10000', build(many), 'accept', 'entry counts', 'exactly the 10,000 ceiling')
case('entries_10001', build(many + [E('d/x', b'', 0)]), 'reject', 'entry counts')

# --- aggregate expanded size / ratio (declared sizes; inspection-time checks)
junk = os.urandom(int(0.7 * MiB) + 10)
case('aggregate_3x70MiB', build([E('p%d' % i, b'', 8, comp=junk, csize=len(junk), usize=70 * MiB, crc=0) for i in range(3)]), 'reject', 'aggregate expanded size')
case('aggregate_2x70MiB_inspect_only', build([E('p%d' % i, b'', 8, comp=junk, csize=len(junk), usize=70 * MiB, crc=0) for i in range(2)]), 'info', 'aggregate expanded size', 'inspection should pass; reads fail (junk data)')
small = os.urandom(10485)
case('ratio_1MiB_over_100', build([E('r', b'', 8, comp=small, usize=MiB, crc=0)]), 'reject', 'ratio')
small2 = os.urandom(10486)
case('ratio_1MiB_at_100', build([E('r', b'', 8, comp=small2, usize=MiB, crc=0)]), 'info', 'ratio', 'inspection should pass (1048576 <= 10486*100)')
case('ratio_exempt_below_1MiB', build([E('r', b'\0' * (MiB - 1), 8)]), 'accept', 'ratio', '~1000:1 entry below the 1 MiB threshold is exempt by policy')
z200 = b'\0' * (MiB - 1); cz = raw_deflate(z200, 9)
case('aggregate_200_exempt_entries', build([E('e%03d' % i, z200, 8, comp=cz) for i in range(200)]), 'accept', 'aggregate expanded size', '200 x (1 MiB-1) = just under 200 MiB from a small source')
case('aggregate_201_exempt_entries', build([E('e%03d' % i, z200, 8, comp=cz) for i in range(201)]), 'reject', 'aggregate expanded size')

# --- paths
for nm, why in [('../evil', 'traversal'), ('a/../../evil', 'traversal'), ('a/./b', 'dot segment'), ('/abs', 'absolute'), ('//server/share', 'UNC'),
                ('a\\b', 'backslash'), ('..\\evil', 'backslash traversal'), ('C:/x', 'drive'), ('C:x', 'drive-relative'), ('a:stream', 'ADS'),
                ('a//b', 'empty segment'), ('a/', 'dir with data'), ('a%2f..%2fb', 'percent'), ('a\x00b', 'NUL'), ('a\x1fb', 'control'), ('a\x7fb', 'DEL'),
                ('.', 'dot'), ('..', 'dotdot'), ('', 'empty'), ('x' * 4097, 'too long')]:
    case('path_' + ''.join(ch if ch.isalnum() else '_' for ch in why), build([E(nm, b'data' if not nm.endswith('/') else b'x', 0)]), 'reject', 'path traversal/absolute/backslash/drive')
for nm, why in [('a.', 'trailing dot'), ('a ', 'trailing space'), (' a', 'leading space'), ('CON', 'windows device'), ('a\u200bb', 'zero-width'),
                ('a\u202eb', 'bidi override'), ('\uff41', 'fullwidth a'), ('a\u0085b', 'C1 control NEL'), ('a?*<>|"', 'windows reserved chars')]:
    case('pathinfo_' + ''.join(ch if ch.isalnum() else '_' for ch in why), build([E(nm, b'data', 0)]), 'info', 'filename canonicalization', why)
case('path_highbyte_no_utf8_flag', build([E(b'caf\xe9', b'data', 0)]), 'reject', 'filename canonicalization', 'CP437 name without bit 11')
case('path_invalid_utf8', build([E(b'caf\xc3', b'data', 0, flags=0x800)]), 'reject', 'filename canonicalization')
case('path_overlong_utf8_slash', build([E(b'a\xc0\xafb', b'data', 0, flags=0x800)]), 'reject', 'filename canonicalization', 'overlong encoding of /')
case('path_surrogate_utf8', build([E(b'a\xed\xa0\x80b', b'data', 0, flags=0x800)]), 'reject', 'filename canonicalization')
case('path_utf8_flag_ascii_ok', build([E(b'xl/a.xml', b'data', 0, flags=0x800)]), 'accept', 'filename canonicalization')

# --- duplicates and collisions
nfc = unicodedata.normalize('NFC', 'caf\u00e9.xml'); nfd = unicodedata.normalize('NFD', nfc)
case('dup_exact', build([E('a.xml', b'1'), E('a.xml', b'2')]), 'reject', 'duplicates')
case('dup_case', build([E('xl/A.xml', b'1'), E('XL/a.xml', b'2')]), 'reject', 'case duplicates')
case('dup_nfc_nfd', build([E(nfc, b'1'), E(nfd, b'2')]), 'reject', 'Unicode normalization duplicates')
case('dup_kelvin_K', build([E('\u212a.xml', b'1'), E('k.xml', b'2')]), 'reject', 'Unicode normalization duplicates', 'U+212A KELVIN SIGN NFC->K')
case('dup_sharp_s', build([E('stra\u00dfe', b'1'), E('STRASSE', b'2')]), 'info', 'case duplicates', 'toUpperCase(ß)=SS; fail-closed collision expected')
case('dup_dotless_i', build([E('\u0131.xml', b'1'), E('i.xml', b'2')]), 'info', 'case duplicates', 'toUpperCase(ı)=I')
case('dup_fullwidth', build([E('\uff21.xml', b'1'), E('A.xml', b'2')]), 'info', 'Unicode normalization duplicates', 'NFKC-only equivalence; not collapsed by NFC')
case('dup_file_and_dir_same', build([E('a', b'1'), E('a/', b'', 0)]), 'reject', 'file/directory collisions')
case('collide_file_then_child', build([E('a', b'1'), E('a/b', b'2')]), 'reject', 'file/directory collisions')
case('collide_child_then_file_case', build([E('A/b', b'2'), E('a', b'1')]), 'reject', 'file/directory collisions')
case('collide_deep', build([E('x/y', b'1'), E('X/Y/z', b'2')]), 'reject', 'file/directory collisions')
case('dir_attr_without_slash', build([E('d', b'', 0, attr=0x41ed0000)]), 'reject', 'file/directory collisions')
case('symlink_attr', build([E('l', b'target', 0, attr=0xa1ff0000)]), 'reject', 'special entries')
case('fifo_attr', build([E('f', b'', 0, attr=0x11a40000)]), 'reject', 'special entries')

# --- hidden/overlapping data
case('hidden_gap_between_entries', build(ok, gap_after=0), 'reject', 'hidden data')
case('hidden_gap_before_cd', build(ok, gap_after=1), 'reject', 'hidden data')
case('overlap_two_central_same_local', build([E('a', b'same'), E('b', b'same')], shared_local={1: 0}), 'reject', 'overlap', 'two central records reference one local header')
def overlap_into_next():
    a = E('a', b'A' * 100); b = E('b', b'B' * 100); z = build([a, b]); return z
# entry whose compressed size extends into the next local header (inconsistent sizes)
L0 = 30 + 1
z = bytearray(build([E('a', b'A' * 100, 0), E('b', b'B' * 100, 0)]))
case('overlap_size_into_next', build([E('a', b'A' * 100, 0, csize=150, usize=150, lcsize=150, lusize=150), E('b', b'B' * 100, 0)]), 'reject', 'overlap')
case('entry_overlaps_cd', build([E('a', b'A' * 100, 0, csize=130, usize=130, lcsize=130, lusize=130)]), 'reject', 'entries overlapping the central directory')
case('local_offset_into_cd', build([E('a', b'A' * 10, 0, offset=200)]), 'reject', 'entries overlapping the central directory')
case('prepended_sfx', build(ok, prepend=b'MZ' + b'\0' * 100), 'reject', 'prepended data')
case('appended_after_eocd', build(ok, append=b'trailing'), 'reject', 'appended data')
case('cd_trailing_bytes_in_cd_size', build(ok, cd_extra=b'\0' * 10), 'reject', 'hidden data')
case('cd_order_reversed', build(ok, order=[1, 0]), 'accept', 'overlap', 'central order differs from local order (legal)')
case('hidden_in_local_extra', build([E('a', b'data', 0, lextra=struct.pack('<HH', 0xCAFE, 4000) + b'H' * 4000)]), 'info', 'hidden data', 'arbitrary unknown local extra field payload')
case('hidden_in_central_comment', build([E('a', b'data', 0, ccomment=b'H' * 4000)]), 'info', 'hidden data', 'file comment payload')
case('hidden_in_eocd_comment', build(ok, comment=b'PK\x03\x04' + b'H' * 60000), 'info', 'hidden data', 'archive comment with embedded local signature')

# --- ZIP64 / encryption / methods
case('zip64_extra_central', build([E('a', b'data', 0, cextra=struct.pack('<HHQ', 1, 8, 4))]), 'reject', 'ZIP64')
case('zip64_extra_local', build([E('a', b'data', 0, lextra=struct.pack('<HHQ', 1, 8, 4))]), 'reject', 'ZIP64')
case('zip64_ffffffff_sizes', build([E('a', b'data', 0, csize=0xffffffff, usize=0xffffffff)]), 'reject', 'ZIP64')
case('zip64_ffffffff_offset', build([E('a', b'data', 0, offset=0xffffffff)]), 'reject', 'ZIP64')
def zip64_eocd():
    base = build(ok); i = base.rfind(b'PK\x05\x06'); eocd = base[i:]; head = base[:i]
    cdstart = struct.unpack_from('<I', eocd, 16)[0]; cdsize = struct.unpack_from('<I', eocd, 12)[0]
    z64 = struct.pack('<IQHHIIQQQQ', 0x06064b50, 44, 45, 45, 0, 0, 2, 2, cdsize, cdstart)
    loc = struct.pack('<IIQI', 0x07064b50, 0, len(head), 1)
    return head + z64 + loc + eocd
case('zip64_eocd_record_and_locator', zip64_eocd(), 'reject', 'ZIP64')
case('encrypted_bit0', build([E('a', b'data', 0, flags=1)]), 'reject', 'encryption')
case('strong_encryption_bit6', build([E('a', b'data', 0, flags=0x41)]), 'reject', 'encryption')
case('masked_headers_bit13', build([E('a', b'data', 0, flags=0x2000)]), 'reject', 'encryption')
case('aes_extra_method99', build([E('a', b'data', 99, comp=b'data', cextra=struct.pack('<HHHHBH', 0x9901, 7, 2, 0x4541, 3, 8))]), 'reject', 'encryption')
case('aes_extra_only', build([E('a', b'data', 0, cextra=struct.pack('<HHHHBH', 0x9901, 7, 2, 0x4541, 3, 0))]), 'reject', 'encryption')
for m in (1, 6, 9, 12, 14, 93, 95, 98, 0xffff):
    case('method_%d' % m, build([E('a', b'data', m, comp=b'data')]), 'reject', 'unsupported methods')
case('patched_data_bit5', build([E('a', b'data', 0, flags=0x20)]), 'reject', 'unsupported methods')
case('stored_with_deflate_option_bits', build([E('a', b'data', 0, flags=0x6)]), 'reject', 'unsupported methods')
case('deflate_option_bits_ok', build([E('a', b'data' * 99, 8, flags=0x2)]), 'accept', 'unsupported methods', 'max-compression hint bits are informational')

# --- data descriptors
dd = b'descriptor test ' * 300
case('dd_sig', build([E('a', dd, 8, flags=8, desc='sig'), E('b', b'x')]), 'accept', 'data descriptors')
case('dd_nosig', build([E('a', dd, 8, flags=8, desc='nosig'), E('b', b'x')]), 'accept', 'data descriptors')
case('dd_stored_sig', build([E('a', dd, 0, flags=8, desc='sig')]), 'accept', 'data descriptors')
case('dd_missing', build([E('a', dd, 8, flags=8, desc=None), E('b', b'x')]), 'reject', 'data descriptors')
case('dd_crc_mismatch', build([E('a', dd, 8, flags=8, desc=struct.pack('<IIII', 0x08074b50, 0, len(raw_deflate(dd)), len(dd)))]), 'reject', 'data descriptors')
case('dd_size_mismatch', build([E('a', dd, 8, flags=8, desc=struct.pack('<IIII', 0x08074b50, zlib.crc32(dd), 1, len(dd)))]), 'reject', 'data descriptors')
case('dd_zip64_24byte', build([E('a', dd, 8, flags=8, desc=struct.pack('<IIQQ', 0x08074b50, zlib.crc32(dd), len(raw_deflate(dd)), len(dd)))]), 'reject', 'data descriptors')
case('dd_local_nonzero_matching', build([E('a', dd, 8, flags=8, desc='sig', lcrc=zlib.crc32(dd), lcsize=len(raw_deflate(dd)), lusize=len(dd))]), 'accept', 'data descriptors')
case('dd_local_nonzero_mismatch', build([E('a', dd, 8, flags=8, desc='sig', lcrc=5, lcsize=0, lusize=0)]), 'reject', 'data descriptors')
case('dd_trailing_extra_bytes', build([E('a', dd, 8, flags=8, desc=struct.pack('<IIII', 0x08074b50, zlib.crc32(dd), len(raw_deflate(dd)), len(dd)) + b'XX')]), 'reject', 'data descriptors')

# --- extra fields
case('extra_truncated_header', build([E('a', b'data', 0, cextra=b'\x01')]), 'reject', 'malformed extra fields')
case('extra_size_overrun', build([E('a', b'data', 0, cextra=struct.pack('<HH', 0xCAFE, 50) + b'x' * 10)]), 'reject', 'malformed extra fields')
case('extra_local_size_overrun', build([E('a', b'data', 0, lextra=struct.pack('<HH', 0xCAFE, 50) + b'x' * 10)]), 'reject', 'malformed extra fields')
case('extra_unicode_path_7075', build([E('a', b'data', 0, cextra=struct.pack('<HHB', 0x7075, 5, 1) + b'\0\0\0\0')]), 'reject', 'malformed extra fields')
case('extra_unknown_valid', build([E('a', b'data', 0, cextra=struct.pack('<HH', 0x5455, 5) + b'\x01\0\0\0\0')]), 'accept', 'malformed extra fields', 'extended timestamp')
case('extra_local_differs_from_central', build([E('a', b'data', 0, lextra=struct.pack('<HH', 0x5455, 5) + b'\x01\0\0\0\0')]), 'accept', 'malformed extra fields')

# --- multi-disk / comment length
case('multidisk_eocd_disk', build(ok, eocd=dict(disk=1)), 'reject', 'multi-disk fields')
case('multidisk_eocd_cddisk', build(ok, eocd=dict(cddisk=1)), 'reject', 'multi-disk fields')
case('multidisk_entry_disk', build([E('a', b'data', 0, disk=1)]), 'reject', 'multi-disk fields')
case('comment_len_too_long', build(ok, comment=b'abc', eocd=dict(clen=10)), 'reject', 'comment length abuse')
case('comment_len_too_short', build(ok, comment=b'abcdef', eocd=dict(clen=2)), 'reject', 'comment length abuse')
case('comment_max_65535', build(ok, comment=b'c' * 65535), 'accept', 'comment length abuse')
case('central_comment_len_overrun', build([E('a', b'data', 0, ccl=60000)]), 'reject', 'comment length abuse')
fake = struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, 1, 1, 46 + 1, 0, 0)
case('fake_eocd_in_comment', build(ok, comment=b'XX' + fake[:-2] + struct.pack('<H', 0)), 'info', 'comment length abuse', 'comment contains a self-consistent fake EOCD at the end')
case('cd_start_size_inconsistent', build(ok, eocd=dict(start=10)), 'reject', 'entries overlapping the central directory')
case('truncated_archive', build(ok)[:-30], 'reject', 'malformed')

json.dump(manifest, open(os.path.join(out, 'manifest.json'), 'w'), indent=1)
print(len(manifest), 'archives')
