// ZIP handle lifecycle, concurrency, cancellation and policy-clamp probes.
// Usage: node zip_lifecycle.mjs <checkout> <out.json>
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {deflateRawSync} from 'node:zlib';
const [,, co, outPath] = process.argv;
const Z = await import(pathToFileURL(co + '/pyplot/core/zip-container.mjs'));
const MiB = 1048576, res = [];
function crc32(b) { let c = 0xffffffff; for (const x of b) { c ^= x; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
function zip(specs) { const L = [], C = []; let off = 0; for (const s of specs) { const n = Buffer.from(s.name), raw = Buffer.from(s.data), m = s.method ?? 8, d = m === 8 ? deflateRawSync(raw) : raw, crc = s.crc ?? crc32(raw), l = Buffer.alloc(30), c = Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt16LE(m, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(m, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
  L.push(l, n, d); C.push(c, n); off += 30 + n.length + d.length; }
  const cd = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(specs.length, 8); e.writeUInt16LE(specs.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...L, cd, e]); }
const big = Buffer.alloc(600000); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 9)) & 255;
const src = zip([{name: 'a', data: big}, {name: 'b', data: 'second'}, {name: 'c', data: 'third'}]);
const open = () => Z.inspectBoundedZip(new Blob([src]), {});
const outcome = async p => { try { const v = await p; return 'ok:' + v; } catch (e) { return (e?.name === 'DataError' ? e.code : 'NON_DATAERROR:' + e?.name) + ':' + e?.message; } };
async function check(name, expectFn, fn) { let got; try { got = await fn(); } catch (e) { got = 'THREW ' + e; } const pass = expectFn(got); res.push({name, pass, got}); console.log(pass ? 'PASS' : 'FAIL', name, '->', JSON.stringify(got)); }
const isRej = code => g => typeof g === 'string' && g.startsWith(code);
for (const route of ['readZipEntryCandidate', 'readZipEntry']) {
  const R = Z[route];
  await check(`${route}: concurrent read of second entry while first active is rejected; first completes`, g => g[0].startsWith('ok') && g[1].startsWith('INVALID_ZIP') && g[2].startsWith('ok'), async () => {
    const a = await open(); let release; const gate = new Promise(r => release = r);
    const first = outcome(R(a, a.entries[0], {onChunk: async () => { await gate; }}));
    await new Promise(r => setTimeout(r, 20)); const second = await outcome(R(a, a.entries[1], {onChunk() {}})); release();
    const f = await first; const again = await outcome(R(a, a.entries[1], {onChunk() {}})); return [f, second, again]; });
  await check(`${route}: two archive handles over the same Blob read concurrently`, g => g.every(x => x.startsWith('ok')), async () => {
    const [a, b] = await Promise.all([open(), open()]); return Promise.all([outcome(R(a, a.entries[0], {onChunk() {}})), outcome(R(b, b.entries[0], {onChunk() {}}))]); });
  await check(`${route}: repeated entry handle rejected`, g => g[0].startsWith('ok') && g[1].startsWith('INVALID_ZIP'), async () => { const a = await open(); return [await outcome(R(a, a.entries[1], {onChunk() {}})), await outcome(R(a, a.entries[1], {onChunk() {}}))]; });
  await check(`${route}: foreign entry (other archive) rejected`, isRej('INVALID_ZIP'), async () => { const a = await open(), b = await open(); return outcome(R(a, b.entries[1], {onChunk() {}})); });
  await check(`${route}: cloned entry object rejected`, isRej('INVALID_ZIP'), async () => { const a = await open(); return outcome(R(a, {...a.entries[1]}, {onChunk() {}})); });
  await check(`${route}: forged archive object rejected`, isRej('INVALID_ZIP'), async () => { const a = await open(); const f = Object.freeze({entries: a.entries, expandedBytes: a.expandedBytes}); return outcome(R(f, a.entries[1], {onChunk() {}})); });
  await check(`${route}: missing onChunk rejected`, isRej('INVALID_ZIP'), async () => { const a = await open(); return outcome(R(a, a.entries[1], {})); });
  await check(`${route}: archive invalid after consumer throw`, g => g[0].includes('consumer') && g[1].startsWith('INVALID_ZIP'), async () => { const a = await open(); return [await outcome(R(a, a.entries[1], {onChunk() { throw new Error('consumer'); }})), await outcome(R(a, a.entries[2], {onChunk() {}}))]; });
  await check(`${route}: pre-aborted signal -> ABORTED and archive invalidated`, g => g[0].startsWith('ABORTED') && g[1].startsWith('INVALID_ZIP'), async () => { const a = await open(), c = new AbortController(); c.abort(); return [await outcome(R(a, a.entries[1], {signal: c.signal, onChunk() {}})), await outcome(R(a, a.entries[2], {onChunk() {}}))]; });
  await check(`${route}: abort mid-entry stops delivery within one 64 KiB chunk`, g => g.res.startsWith('ABORTED') && g.delivered <= 65536, async () => { const a = await open(), c = new AbortController(); let delivered = 0; const r = await outcome(R(a, a.entries[0], {signal: c.signal, onChunk: x => { delivered += x.length; c.abort(); }})); return {res: r, delivered}; });
  await check(`${route}: CRC failure invalidates archive`, g => g[0].startsWith('INVALID_ZIP') && g[1].startsWith('INVALID_ZIP'), async () => { const a = await Z.inspectBoundedZip(new Blob([zip([{name: 'x', data: big, crc: 1}, {name: 'y', data: 'ok'}])]), {}); let n = 0; return [await outcome(R(a, a.entries[0], {onChunk: c => { n += c.length; }})), await outcome(R(a, a.entries[1], {onChunk() {}}))]; });
  await check(`${route}: consumer mutating delivered chunks does not affect CRC or later data`, g => g.startsWith('ok'), async () => { const a = await open(); return outcome(R(a, a.entries[0], {onChunk: c => c.fill(0)})); });
}
await check('candidate delivers unverified bytes before CRC failure (staging required)', g => true, async () => { const a = await Z.inspectBoundedZip(new Blob([zip([{name: 'x', data: big, crc: 1}])]), {}); let n = 0; const r = await outcome(Z.readZipEntryCandidate(a, a.entries[0], {onChunk: c => { n += c.length; }})); return {result: r, bytesDeliveredBeforeFailure: n}; });
await check('inspect: pre-aborted signal -> ABORTED', isRej('ABORTED'), async () => { const c = new AbortController(); c.abort(); return outcome(Z.inspectBoundedZip(new Blob([src]), {signal: c.signal})); });
for (const [k, v] of [['maxSourceBytes', 51 * MiB], ['maxExpandedBytes', 201 * MiB], ['maxEntries', 10001], ['maxEntryRatio', 101], ['ratioMinBytes', 2 * MiB], ['maxEntries', 0], ['maxEntries', 1.5]])
  await check(`policy clamp rejects ${k}=${v}`, isRej('DATASET_LIMIT'), () => outcome((async () => Z.inspectBoundedZip(new Blob([src]), {[k]: v}))())); // note: throws synchronously
await check('policy: stricter caller limit honoured (maxEntries=2 on 3-entry archive)', isRej('INVALID_ZIP'), () => outcome(Z.inspectBoundedZip(new Blob([src]), {maxEntries: 2})));
await check('source > 50 MiB rejected at inspection', isRej('INVALID_ZIP'), () => outcome(Z.inspectBoundedZip(new Blob([Buffer.alloc(50 * MiB + 1)]), {})));
await check('non-Blob source rejected', isRej('INVALID_ZIP'), () => outcome(Z.inspectBoundedZip(src, {})));
writeFileSync(outPath, JSON.stringify(res, null, 1));
console.log('pass', res.filter(r => r.pass).length, 'of', res.length);
