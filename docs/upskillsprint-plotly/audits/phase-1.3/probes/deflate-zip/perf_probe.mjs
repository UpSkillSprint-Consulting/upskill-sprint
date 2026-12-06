// Adversarial CPU and time-to-cancel measurements for the bounded decoder.
// Usage: node --expose-gc perf_probe.mjs <checkout> <adversarial-dir> <out.json>
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {deflateRawSync, constants} from 'node:zlib';
const [,, checkout, adv, outPath] = process.argv;
const {inflateRawBounded} = await import(pathToFileURL(checkout + '/pyplot/core/deflate-bounded.mjs'));
const zipMod = await import(pathToFileURL(checkout + '/pyplot/core/zip-container.mjs'));
const MiB = 1048576;

class BW { constructor(cap) { this.b = new Uint8Array(cap); this.p = 0; this.acc = 0; this.n = 0; }
  bits(v, n) { for (let i = 0; i < n; i++) { this.acc |= ((v >>> i) & 1) << this.n; if (++this.n === 8) { this.b[this.p++] = this.acc; this.acc = 0; this.n = 0; } } }
  huff(code, n) { for (let i = n - 1; i >= 0; i--) this.bits((code >>> i) & 1, 1); }
  bytes() { if (this.n) { this.b[this.p++] = this.acc; this.n = 0; } return this.b.slice(0, this.p); } }

function emptyFixed(n) { const w = new BW(Math.ceil(n * 10 / 8) + 16); for (let i = 0; i < n; i++) { w.bits(i === n - 1 ? 1 : 0, 1); w.bits(1, 2); w.bits(0, 7); } return w.bytes(); }
function emptyStored(n) { const o = new Uint8Array(n * 5); for (let i = 0; i < n; i++) o.set([i === n - 1 ? 1 : 0, 0, 0, 255, 255], i * 5); return o; }
function repeatUnit(unit, final, n) { const o = new Uint8Array(unit.length * n + final.length); for (let i = 0; i < n; i++) o.set(unit, i * unit.length); o.set(final, unit.length * n); return o; }
// Fixed block: 1 literal then `m` matches of length 258 at distance d (d in 1,7,258), then EOB.
function matchFlood(m, d) {
  const w = new BW(Math.ceil(m * 24 / 8) + 1024); w.bits(1, 1); w.bits(1, 2); w.huff(0x30 + 0x41, 8); // literal 'A'
  let pre = 1; // bytes needed before distance d is valid
  for (let i = 0; i < Math.ceil(d / 258) + 1 && d > 1; i++) { w.huff(0x30 + 0x42, 8); pre++; } // a few more literals
  // literal 0..143: 8-bit codes 0x30+lit. Make sure history >= d
  while (pre < d) { w.huff(0x30 + (pre & 63), 8); pre++; }
  for (let i = 0; i < m; i++) {
    w.huff(0xC5, 8); // symbol 285 (length 258)
    if (d === 1) w.huff(0, 5); else if (d === 7) { w.huff(5, 5); w.bits(0, 1); } else { w.huff(16, 5); w.bits(1, 7); }
  }
  w.huff(0, 7); return {data: w.bytes(), out: pre + m * 258};
}

function measure(name, data, expected, opts = {}) {
  globalThis.gc?.();
  const it = inflateRawBounded(data, expected, opts); let maxSlice = 0, slices = 0, out = 0, nulls = 0, err = null;
  const t0 = performance.now();
  try {
    for (;;) { const s = performance.now(); const r = it.next(); const dt = performance.now() - s; if (dt > maxSlice) maxSlice = dt; slices++;
      if (r.done) break; if (r.value === null) nulls++; else out += r.value.length; }
  } catch (e) { err = e.message; }
  const ms = performance.now() - t0;
  const r = {name, inputBytes: data.length, outputBytes: out, ms: +ms.toFixed(1), nsPerInputByte: +(ms * 1e6 / data.length).toFixed(1), nsPerOutputByte: out ? +(ms * 1e6 / out).toFixed(2) : null, maxSyncSliceMs: +maxSlice.toFixed(2), slices, nullYields: nulls, error: err};
  console.log(JSON.stringify(r)); return r;
}
const results = {node: process.versions.node, measurements: [], zip: []};
const M = (...a) => results.measurements.push(measure(...a));

const dynU = new Uint8Array(readFileSync(adv + '/dyn_deep_unit.bin')), dynF = new Uint8Array(readFileSync(adv + '/dyn_deep_final.bin'));
// Warm-up
measure('warmup', emptyFixed(1000), 0);
M('empty fixed blocks x999,999 (cooperative)', emptyFixed(999999), 0, {cooperative: true});
M('empty fixed blocks x1,000,001 (block-limit)', emptyFixed(1000001), 0, {cooperative: true});
M('empty stored blocks x999,999 (cooperative)', emptyStored(999999), 0, {cooperative: true});
M('dynamic 15-bit-tree headers x100,000 (cooperative)', repeatUnit(dynU, dynF, 99999), 0, {cooperative: true});
M('dynamic 15-bit-tree headers x999,999 (cooperative)', repeatUnit(dynU, dynF, 999999), 0, {cooperative: true});
for (const d of [1, 7, 258]) { const {data, out} = matchFlood(Math.floor(200 * MiB / 258) - 2, d); M(`len-258 matches dist ${d}, ~200 MiB out (cooperative)`, data, out, {cooperative: true}); }
{ const raw = new Uint8Array(48 * MiB); for (let i = 0; i < raw.length; i++) raw[i] = (Math.imul(i, 2654435761) >>> 24); const z = deflateRawSync(raw, {level: 0}); M('stored blocks 48 MiB payload', new Uint8Array(z), raw.length, {cooperative: true}); }
{ const raw = new Uint8Array(48 * MiB); let s = 1; for (let i = 0; i < raw.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; raw[i] = s >>> 24; } const z = deflateRawSync(raw, {strategy: constants.Z_HUFFMAN_ONLY}); M('huffman-only random 48 MiB', new Uint8Array(z), raw.length, {cooperative: true}); }
{ const raw = Buffer.alloc(48 * MiB); for (let i = 0; i < raw.length; i++) raw[i] = 'steel pipe heat charpy 1234 <c r="A1"><v>0.5</v></c>\n'.charCodeAt(i % 52) ^ ((i * 7919) >>> 13 & 3); const z = deflateRawSync(raw, {level: 9}); M('level-9 text-like 48 MiB', new Uint8Array(z), raw.length, {cooperative: true}); }

// ---- ZIP-level time-to-cancel and deadline through readZipEntryCandidate
function crc32(b) { let c = 0xffffffff; for (const x of b) { c ^= x; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
function oneEntryZip(name, comp, rawLen, crc) {
  const n = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(rawLen, 22); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(rawLen, 24); c.writeUInt16LE(n.length, 28);
  const cdOff = 30 + n.length + comp.length; e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(cdOff, 16);
  return Buffer.concat([l, n, comp, c, n, e]);
}
async function cancelProbe(name, zipBuf, abortAfterMs) {
  const a = await zipMod.inspectBoundedZip(new Blob([zipBuf]), {});
  const ctl = new AbortController(); let abortedAt = 0, delivered = 0, maxGap = 0, last = performance.now();
  const loopProbe = setInterval(() => { const now = performance.now(); maxGap = Math.max(maxGap, now - last); last = now; }, 1);
  setTimeout(() => { abortedAt = performance.now(); ctl.abort(); }, abortAfterMs);
  const t0 = performance.now(); let outcome;
  try { await zipMod.readZipEntryCandidate(a, a.entries[0], {signal: ctl.signal, onChunk: c => { delivered += c.length; }}); outcome = 'completed'; } catch (e) { outcome = e.code; }
  const end = performance.now(); clearInterval(loopProbe);
  const r = {name, abortAfterMs, outcome, cancelLatencyMs: abortedAt ? +(end - abortedAt).toFixed(2) : null, totalMs: +(end - t0).toFixed(1), delivered, maxEventLoopGapMs: +maxGap.toFixed(2)};
  console.log(JSON.stringify(r)); results.zip.push(r);
}
await cancelProbe('cancel during 15-bit dynamic-header flood (999,999 blocks)', oneEntryZip('xl/a.xml', Buffer.from(repeatUnit(dynU, dynF, 999999)), 0, 0), 500);
await cancelProbe('cancel during empty-fixed flood', oneEntryZip('xl/a.xml', Buffer.from(emptyFixed(999999)), 0, 0), 200);
{ const m = Math.floor(150 * MiB / 258); const {data, out} = matchFlood(m, 1); const comp = Buffer.from(data);
  // ratio: 150 MiB / comp (~ 1.2 MiB?) must be <= 100 for entries >= 1 MiB; compute and report
  console.log('match flood ratio', out / comp.length);
  if (out <= comp.length * 100) await cancelProbe('cancel during dist-1 match flood', oneEntryZip('xl/a.xml', comp, out, 0), 300);
  else results.zip.push({name: 'dist-1 match flood via ZIP', skipped: 'ratio ' + (out / comp.length).toFixed(0) + ':1 exceeds 100:1 policy (rejected at inspection)'});
}
// Deadline enforcement: advance performance.now by 300 s after 100 ms.
{
  const zipBuf = oneEntryZip('xl/a.xml', Buffer.from(repeatUnit(dynU, dynF, 999999)), 0, 0);
  const a = await zipMod.inspectBoundedZip(new Blob([zipBuf]), {});
  const realNow = performance.now.bind(performance); let skew = 0; performance.now = () => realNow() + skew;
  const t0 = realNow(); setTimeout(() => { skew = 300001; }, 100); let outcome, msg;
  try { await zipMod.readZipEntryCandidate(a, a.entries[0], {onChunk() {}}); outcome = 'completed'; } catch (e) { outcome = e.code; msg = e.message; }
  const r = {name: 'deadline: clock advanced by 300,001 ms at t=100 ms', outcome, msg, realMsUntilRejection: +(realNow() - t0).toFixed(1)};
  delete performance.now; console.log(JSON.stringify(r)); results.zip.push(r);
}
writeFileSync(outPath, JSON.stringify(results, null, 1));
