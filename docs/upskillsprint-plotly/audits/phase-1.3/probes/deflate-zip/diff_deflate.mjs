// Differential runner: bounded decoder vs Python zlib (recorded in corpus) and
// Node zlib.inflateRawSync (live). Usage:
//   node diff_deflate.mjs <checkout> <corpus.bin> <results.json> [coopEvery=5]
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
const [,, checkout, corpusPath, outPath, coopArg] = process.argv;
const {inflateRawBounded} = await import(pathToFileURL(checkout + '/pyplot/core/deflate-bounded.mjs'));
const coopEvery = Number(coopArg ?? 5);
const buf = readFileSync(corpusPath);
const meta = JSON.parse(readFileSync(corpusPath.replace(/corpus\.bin$/, 'corpus.json')));
const sha = b => createHash('sha256').update(b).digest('hex');

function run(data, expected, opts = {}) {
  const t0 = process.hrtime.bigint();
  const h = createHash('sha256'); let len = 0, chunks = 0, err = null; const seen = new Set(); const problems = [];
  try {
    for (const c of inflateRawBounded(data, expected, opts)) {
      if (c === null) { if (!opts.cooperative) problems.push('null chunk outside cooperative'); continue; }
      if (!(c instanceof Uint8Array) || c.length === 0 || c.length > 65536) problems.push('bad chunk size ' + c?.length);
      if (c.buffer.byteLength !== c.length || c.byteOffset !== 0) problems.push('chunk is a view into a larger buffer');
      if (seen.has(c.buffer)) problems.push('chunk buffer reused');
      seen.add(c.buffer); h.update(c); len += c.length; chunks++;
      c.fill(0xA5); // consumer scribbles over delivered memory: must not affect later output
    }
  } catch (e) { err = e; }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return {ok: !err, err, hash: err ? null : h.digest('hex'), len, chunks, ms, problems};
}
const errClass = e => !e ? null : (e.name === 'DataError' && e.code === 'INVALID_ZIP') ? 'INVALID_ZIP' : `NON_DATAERROR:${e.name}:${e.code}:${e.message}`;

const stats = {}; const divergences = []; const falseRejects = []; const anomalies = []; const refDisagree = [];
let off = 0, n = 0, maxMs = 0, maxMsCase = null, maxNsPerByte = 0, maxNsCase = null, totalIn = 0, totalOut = 0;
const msgCounts = {};
while (off < buf.length) {
  if (buf.toString('latin1', off, off + 4) !== 'DCAS') throw Error('corrupt corpus at ' + off);
  const id = buf.readUInt32LE(off + 4), cat = meta.categories[buf[off + 8]], refOk = buf[off + 9] === 1;
  const refLen = buf.readUInt32LE(off + 10), origLen = buf.readUInt32LE(off + 14);
  const refHash = buf.subarray(off + 18, off + 50).toString('hex'); const dlen = buf.readUInt32LE(off + 50);
  const data = new Uint8Array(buf.subarray(off + 54, off + 54 + dlen)); off += 54 + dlen; n++;
  const st = stats[cat] ??= {cases: 0, refAccept: 0, refReject: 0, identical: 0, rejectedValid: 0, rejectedInvalid: 0, acceptedInvalid: 0, wrongOutput: 0, offByOneAccepted: 0, coopChecked: 0};
  st.cases++; totalIn += dlen;
  const coop = n % coopEvery === 0;
  const record = r => {
    if (r.ms > maxMs) { maxMs = r.ms; maxMsCase = {id, cat, dlen, out: r.len}; }
    const per = r.ms * 1e6 / Math.max(1, dlen); if (dlen >= 64 && per > maxNsPerByte) { maxNsPerByte = per; maxNsCase = {id, cat, dlen, ms: r.ms}; }
    if (r.problems.length) anomalies.push({id, cat, problems: [...new Set(r.problems)]});
    const ec = errClass(r.err); if (ec && ec !== 'INVALID_ZIP') anomalies.push({id, cat, error: ec});
    if (r.err) msgCounts[r.err.message] = (msgCounts[r.err.message] ?? 0) + 1;
  };
  if (refOk) {
    st.refAccept++;
    const r = run(data, refLen, {cooperative: coop}); record(r); if (coop) st.coopChecked++;
    if (r.ok && r.hash === refHash && r.len === refLen) { st.identical++; totalOut += r.len; }
    else if (r.ok) { st.wrongOutput++; divergences.push({id, cat, kind: 'WRONG_OUTPUT', len: r.len, refLen}); }
    else { st.rejectedValid++; falseRejects.push({id, cat, msg: r.err.message, dlen, refLen}); }
    for (const exp of [refLen + 1, refLen - 1, refLen + 65536]) {
      if (exp < 0) continue; const q = run(data, exp); record(q);
      if (q.ok) { st.offByOneAccepted++; divergences.push({id, cat, kind: 'ACCEPTED_WRONG_DECLARED_SIZE', exp, refLen}); }
    }
    // Secondary reference: Node zlib
    let nodeOut = null; try { nodeOut = inflateRawSync(data); } catch {}
    if (!nodeOut || sha(nodeOut) !== refHash) refDisagree.push({id, cat, node: nodeOut ? 'different output' : 'rejected'});
  } else {
    st.refReject++;
    const a = run(data, origLen); record(a);
    const b = run(data, Number.MAX_SAFE_INTEGER, {cooperative: coop}); record(b); if (coop) st.coopChecked++;
    let accepted = a.ok ? {exp: origLen, r: a} : null;
    if (!accepted && b.ok) accepted = {exp: Number.MAX_SAFE_INTEGER, r: b};
    if (!accepted && b.err?.message === 'DEFLATE: expanded size mismatch') {
      // Stream decodes completely; find exact T by bisection then test acceptance at T.
      let lo = 0, hi = 1 << 30;
      while (lo < hi) { const mid = Math.floor((lo + hi) / 2); const q = run(data, mid); if (q.ok) { lo = hi = mid; accepted = {exp: mid, r: q}; break; } if (/exceeded declaration/.test(q.err.message)) lo = mid + 1; else hi = mid; }
      if (!accepted) { const q = run(data, lo); if (q.ok) accepted = {exp: lo, r: q}; }
    }
    if (accepted) { st.acceptedInvalid++; divergences.push({id, cat, kind: 'ACCEPTED_WHERE_REFERENCE_REJECTS', exp: accepted.exp, outLen: accepted.r.len, outHash: accepted.r.hash, hex: Buffer.from(data.subarray(0, 48)).toString('hex'), dlen}); }
    else st.rejectedInvalid++;
  }
}
const result = {cases: n, totalInputBytes: totalIn, totalIdenticalOutputBytes: totalOut, stats, divergences, falseRejects, anomalies: anomalies.slice(0, 200), anomalyCount: anomalies.length, referenceDisagreements: refDisagree.slice(0, 50), referenceDisagreementCount: refDisagree.length, maxCaseMs: maxMs, maxCase: maxMsCase, maxNsPerInputByte: maxNsPerByte, maxNsCase, errorMessages: msgCounts, node: process.versions.node, nodeZlib: process.versions.zlib, pythonZlib: meta.python_zlib};
writeFileSync(outPath, JSON.stringify(result, null, 1));
const tot = Object.values(stats).reduce((a, s) => { for (const k in s) a[k] = (a[k] ?? 0) + s[k]; return a; }, {});
console.log(JSON.stringify({cases: n, totals: tot, divergences: divergences.length, falseRejects: falseRejects.length, anomalies: anomalies.length, refDisagree: refDisagree.length, maxMs, maxMsCase, maxNsPerByte, maxNsCase}, null, 1));
