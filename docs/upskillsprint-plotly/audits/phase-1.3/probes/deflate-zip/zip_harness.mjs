// Runs crafted ZIP corpus against inspectBoundedZip + readZipEntryCandidate and
// readZipEntry (native path), then lifecycle/concurrency probes.
// Usage: node zip_harness.mjs <checkout> <zip-corpus-dir> <out.json>
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const [,, checkout, dir, outPath] = process.argv;
const Z = await import(pathToFileURL(checkout + '/pyplot/core/zip-container.mjs'));
const manifest = JSON.parse(readFileSync(dir + '/manifest.json'));
const isData = e => e?.name === 'DataError';
async function exercise(buf, route) {
  const r = {inspect: null, entries: 0, reads: [], error: null};
  let a;
  try { a = await Z.inspectBoundedZip(new Blob([buf]), {}); r.inspect = 'ok'; r.entries = a.entries.length; r.names = a.entries.slice(0, 5).map(e => e.name); }
  catch (e) { r.inspect = isData(e) ? e.code : 'NON_DATAERROR ' + e; r.error = e.message; return r; }
  for (const e of a.entries) {
    if (e.name.endsWith('/')) continue;
    const parts = []; let n = 0;
    try { const read = route === 'candidate' ? Z.readZipEntryCandidate : Z.readZipEntry;
      n = await read(a, e, {onChunk: c => { if (parts.length < 4096) parts.push(Buffer.from(c)); }});
      r.reads.push({name: e.name, ok: true, n, sha: (await import('node:crypto')).createHash('sha256').update(Buffer.concat(parts)).digest('hex')});
    } catch (err) { r.reads.push({name: e.name, ok: false, code: isData(err) ? err.code : 'NON_DATAERROR', msg: err.message}); break; }
  }
  return r;
}
// Python zipfile view (reference for content of accepted archives)
function pyView(path) {
  try { return JSON.parse(execFileSync('python3', ['-I', '-c', `
import zipfile,hashlib,json,sys
try:
  z=zipfile.ZipFile(sys.argv[1]); out={}
  for i in z.infolist():
    if i.filename.endswith('/'): continue
    try: out[i.filename]=hashlib.sha256(z.read(i)).hexdigest()
    except Exception as e: out[i.filename]='ERR '+type(e).__name__
  print(json.dumps({'ok':True,'files':out}))
except Exception as e: print(json.dumps({'ok':False,'err':type(e).__name__+': '+str(e)[:80]}))
`, path], {maxBuffer: 1 << 26}).toString()); } catch (e) { return {ok: false, err: 'exec ' + e.message}; }
}
const results = {}; let pass = 0, fail = 0, info = 0;
for (const [name, m] of Object.entries(manifest)) {
  const path = `${dir}/${name}.zip`, buf = readFileSync(path);
  const cand = await exercise(buf, 'candidate'), nat = await exercise(buf, 'native');
  const allOk = r => r.inspect === 'ok' && r.reads.every(x => x.ok);
  const nonData = [cand, nat].some(r => String(r.inspect).startsWith('NON') || r.reads.some(x => x.code === 'NON_DATAERROR'));
  let verdict;
  const py = pyView(path);
  let pyMatch = null;
  if (allOk(cand) && py.ok) pyMatch = cand.reads.every(x => py.files[x.name] === x.sha);
  if (m.expect === 'accept') verdict = allOk(cand) && allOk(nat) && pyMatch !== false ? 'PASS' : 'FAIL';
  else if (m.expect === 'reject') verdict = !allOk(cand) && !allOk(nat) ? 'PASS' : 'FAIL';
  else verdict = 'INFO';
  if (nonData) verdict = 'FAIL(non-DataError)';
  if (verdict === 'PASS') pass++; else if (verdict === 'INFO') info++; else fail++;
  const brief = r => r.inspect !== 'ok' ? `inspect:${r.inspect} ${r.error}` : `inspect:ok entries=${r.entries} reads=${r.reads.map(x => x.ok ? 'ok' : x.code + ':' + x.msg).join('|').slice(0, 160)}`;
  results[name] = {...m, verdict, candidate: brief(cand), native: brief(nat), pythonZipfile: py.ok ? 'ok' : py.err, contentMatchesPython: pyMatch};
  console.log(verdict.padEnd(6), name.padEnd(40), results[name].candidate.slice(0, 150));
}
writeFileSync(outPath, JSON.stringify({pass, fail, info, results}, null, 1));
console.log({pass, fail, info});
