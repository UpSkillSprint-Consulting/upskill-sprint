// Follow-up probes: zlib baseline on the header flood; dist-258 flood; policy-maximal
// ZIP aggregate of ratio-exempt (<1 MiB) dist-1 entries; multi-entry header flood.
// Usage: node --expose-gc perf_probe2.mjs <checkout> <adversarial-dir> <out.json>
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {inflateRawSync} from 'node:zlib';
const [,, checkout, adv, outPath] = process.argv;
const {inflateRawBounded} = await import(pathToFileURL(checkout + '/pyplot/core/deflate-bounded.mjs'));
const Z = await import(pathToFileURL(checkout + '/pyplot/core/zip-container.mjs'));
const MiB = 1048576, res = [];
const log = r => { console.log(JSON.stringify(r)); res.push(r); };
const dynU = readFileSync(adv + '/dyn_deep_unit.bin'), dynF = readFileSync(adv + '/dyn_deep_final.bin');
const rep = (n) => Buffer.concat([...Array(n).fill(dynU), dynF]);
{ const d = rep(999999); let t = performance.now(); inflateRawSync(d); log({name: 'node zlib inflateRawSync on same 48 MB 15-bit header flood', ms: +(performance.now() - t).toFixed(1), nsPerInputByte: +((performance.now() - t) * 1e6 / d.length).toFixed(1)}); }
class BW { constructor(cap) { this.b = new Uint8Array(cap); this.p = 0; this.acc = 0; this.n = 0; }
  bits(v, n) { for (let i = 0; i < n; i++) { this.acc |= ((v >>> i) & 1) << this.n; if (++this.n === 8) { this.b[this.p++] = this.acc; this.acc = 0; this.n = 0; } } }
  huff(c, n) { for (let i = n - 1; i >= 0; i--) this.bits((c >>> i) & 1, 1); }
  bytes() { if (this.n) { this.b[this.p++] = this.acc; this.n = 0; } return Buffer.from(this.b.subarray(0, this.p)); } }
function flood(m, d, lead) { const w = new BW(m * 3 + lead * 2 + 64); w.bits(1, 1); w.bits(1, 2); for (let i = 0; i < lead; i++) w.huff(0x30 + (i & 63), 8);
  for (let i = 0; i < m; i++) { w.huff(0xC5, 8); if (d === 1) w.huff(0, 5); else { w.huff(16, 5); w.bits(1, 7); } } w.huff(0, 7); return {data: w.bytes(), out: lead + m * 258}; }
{ const {data, out} = flood(Math.floor(200 * MiB / 258) - 2, 258, 258); const t = performance.now(); let n = 0, err = null;
  try { for (const c of inflateRawBounded(new Uint8Array(data), out, {cooperative: true})) if (c) n += c.length; } catch (e) { err = e.message; }
  const ms = performance.now() - t; log({name: 'len-258 matches dist 258 ~200 MiB', inputBytes: data.length, out: n, ms: +ms.toFixed(1), nsPerOutputByte: +(ms * 1e6 / n).toFixed(2), err}); }
function crc32(b) { let c = 0xffffffff; for (const x of b) { c ^= x; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
function zipOf(items) { const L = [], C = []; let off = 0; for (const {name, comp, len, crc} of items) { const n = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(len, 22); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(len, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
  L.push(l, n, comp); C.push(c, n); off += 30 + n.length + comp.length; }
  const cd = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(items.length, 8); e.writeUInt16LE(items.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...L, cd, e]); }
{ // 200 ratio-exempt entries of (1 MiB - 1) each = 200 MiB - 200 B aggregate
  const m = Math.floor((MiB - 2) / 258), lead = (MiB - 1) - m * 258; const {data, out} = flood(m, 1, lead);
  let crc = 0; { const raw = Buffer.alloc(out); let p = 0; for (let i = 0; i < lead; i++) raw[p++] = 0x30 + (i & 63) - 0x30; for (; p < out; p++) raw[p] = raw[p - 1]; crc = crc32(raw); }
  const items = Array.from({length: 200}, (_, i) => ({name: 'p' + i, comp: data, len: out, crc}));
  const zip = zipOf(items); const a = await Z.inspectBoundedZip(new Blob([zip]), {}); const t = performance.now(); let total = 0, ok = 0, err = null;
  try { for (const e of a.entries) { total += await Z.readZipEntryCandidate(a, e, {onChunk() {}}); ok++; } } catch (e) { err = e.code + ' ' + e.message; }
  const ms = performance.now() - t;
  log({name: '200 x (1 MiB-1) dist-1 entries (ratio-exempt) via readZipEntryCandidate', zipBytes: zip.length, aggregateRatio: +(total / zip.length).toFixed(0), entriesRead: ok, expanded: total, archiveExpandedBytes: a.expandedBytes, ms: +ms.toFixed(1), err});
  const over = zipOf([...items, {name: 'extra', comp: data, len: out, crc}]); let rej; try { await Z.inspectBoundedZip(new Blob([over]), {}); rej = 'accepted'; } catch (e) { rej = e.code + ' ' + e.message; }
  log({name: '201 such entries (> 200 MiB aggregate)', outcome: rej}); }
{ // two 24 MB header-flood entries: per-entry deadline is not aggregate; measure total
  const half = rep(499999); const zip = zipOf([{name: 'a', comp: half, len: 0, crc: 0}, {name: 'b', comp: half, len: 0, crc: 0}]);
  const a = await Z.inspectBoundedZip(new Blob([zip]), {}); const t = performance.now(); let maxGap = 0, last = performance.now();
  const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; }, 1);
  for (const e of a.entries) await Z.readZipEntryCandidate(a, e, {onChunk() {}}); clearInterval(iv);
  log({name: 'two-entry 48 MB header flood via readZipEntryCandidate (0 output)', zipBytes: zip.length, ms: +(performance.now() - t).toFixed(1), maxEventLoopGapMs: +maxGap.toFixed(1)}); }
writeFileSync(outPath, JSON.stringify(res, null, 1));
