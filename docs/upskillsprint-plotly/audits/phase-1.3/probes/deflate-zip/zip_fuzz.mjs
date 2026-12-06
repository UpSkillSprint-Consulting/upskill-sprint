// Mutation fuzz of valid archives from the crafted corpus. Every outcome must be
// DataError (INVALID_ZIP/ABORTED/DATASET_LIMIT) or full success; accepted+read
// archives are written out for Python zipfile comparison.
// Usage: node zip_fuzz.mjs <checkout> <zip-corpus-dir> <accepted-out-dir> <out.json> [N]
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [,, co, dir, accDir, outPath, nArg] = process.argv; mkdirSync(accDir, {recursive: true});
const Z = await import(pathToFileURL(co + '/pyplot/core/zip-container.mjs'));
const seeds = ['baseline_valid', 'baseline_dir_entry', 'zipfile_8_None', 'zipfile_0_None', 'zipfile_streamed_descriptor', 'dd_sig', 'dd_nosig', 'extra_unknown_valid', 'cd_order_reversed', 'deflate_option_bits_ok'].map(n => readFileSync(`${dir}/${n}.zip`));
let s = 12345; const rnd = n => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % n; };
const N = Number(nArg ?? 20000); const tally = {}; const bad = []; const accepted = []; let maxMs = 0;
for (let i = 0; i < N; i++) {
  const b = Buffer.from(seeds[rnd(seeds.length)]); const k = 1 + rnd(3);
  for (let j = 0; j < k; j++) { const mode = rnd(4), p = mode < 2 ? b.length - 1 - rnd(Math.min(b.length, 200)) : rnd(b.length); // bias to CD/EOCD
    if (mode === 3) b[p] = [0, 0xff, 0x50, 0x4b, 1, 8][rnd(6)]; else b[p] ^= 1 << rnd(8); }
  const t = performance.now(); let res;
  try { const a = await Z.inspectBoundedZip(new Blob([b]), {}); const files = {};
    for (const e of a.entries) { if (e.name.endsWith('/')) continue; const h = createHash('sha256'); await Z.readZipEntryCandidate(a, e, {onChunk: c => h.update(c)}); files[e.name] = h.digest('hex'); }
    res = 'accepted'; accepted.push({i, files}); writeFileSync(`${accDir}/${i}.zip`, b);
  } catch (e) { res = e?.name === 'DataError' ? e.code + ':' + e.message.replace(/[0-9]+/g, '#') : 'NON_DATAERROR:' + e?.name + ':' + e?.message; if (!(e?.name === 'DataError')) bad.push({i, err: res}); }
  maxMs = Math.max(maxMs, performance.now() - t); tally[res] = (tally[res] ?? 0) + 1;
}
writeFileSync(outPath, JSON.stringify({cases: N, maxCaseMs: maxMs, nonDataErrors: bad.length, badSamples: bad.slice(0, 20), acceptedCount: accepted.length, accepted, tally}, null, 1));
console.log({cases: N, accepted: accepted.length, nonDataErrors: bad.length, maxMs}); console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 25));
