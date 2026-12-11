import {execFileSync} from 'node:child_process';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {buildPortabilityQualification, verifyPortabilityQualification} from './pyplot-fixtures/workspace-portability-qualification.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv.length !== 3) throw new Error('Usage: node scripts/build-pyplot-portability-kit.mjs <empty-output-directory>');
const destination = resolve(process.argv[2]);
await mkdir(destination, {recursive: true});
if ((await readdir(destination)).length) throw new Error('Choose an empty output directory to preserve existing results.');

const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
const head = git(['rev-parse', 'HEAD']);
const dirty = Boolean(git(['status', '--porcelain', '--untracked-files=normal']));
const {archives, expected: evidence} = await buildPortabilityQualification();
const expected = {revision: head, dirty, ...evidence};
await verifyPortabilityQualification(expected, name => archives.get(name));

const output = await build({
  root, configFile: false, logLevel: 'silent',
  build: {write: false, minify: true, target: 'es2022', lib: {
    entry: fileURLToPath(new URL('pyplot-fixtures/workspace-portability-operator.mjs', import.meta.url)),
    name: 'PyPlotPortabilityQualification', formats: ['iife']
  }}
});
const product = Array.isArray(output) ? output[0] : output;
const chunks = product.output.filter(item => item.type === 'chunk');
if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length) {
  throw new Error('The verifier must be bundled into a single offline script.');
}
const script = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const manifest = JSON.stringify(expected, null, 2);
const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>PyPlot workspace portability qualification</title>
<style>
body{margin:2rem auto;max-width:45rem;padding:0 1rem;background:#fff;color:#142038;font:1rem/1.5 system-ui}
label{display:block;margin:.75rem 0}input,select,button{font:inherit}button{padding:.4rem .75rem;margin:.25rem .5rem .25rem 0}
pre{padding:1rem;background:#eef3fc;white-space:pre-wrap;overflow-wrap:anywhere}
</style></head><body><main>
<h1>PyPlot workspace portability qualification</h1>
<p>Revision <code>${head}${dirty ? ' (changed checkout, rehearsal only)' : ''}</code></p>
<p>Use the six synthetic archives supplied with this kit, or a single workspace re-exported by another device.</p>
<form id="qualification">
  <label>Physical device <input name="device" required></label>
  <label>Operating system and version <input name="os" required></label>
  <label>Browser and version <input name="browser" required></label>
  <label>Check <select name="mode"><option value="kit">All six supplied archives</option><option value="round-trip">Archive re-exported by the other device</option></select></label>
  <label>Workspace archives <input name="archives" type="file" multiple accept=".ppw" required></label>
  <button type="submit">Verify archives</button>
</form>
<pre id="result" role="status" aria-live="polite">Waiting for the archive files.</pre>
<button id="save-archive" type="button" disabled>Download re-exported archive</button>
<button id="save-report" type="button" disabled>Download result</button>
</main><script type="application/json" id="expected">${manifest.replaceAll('<', '\\u003c')}</script><script>${script}</script></body></html>`;
const operatorGuide = await readFile(new URL('../docs/upskillsprint-plotly/PHASE_1_11_PORTABILITY_OPERATOR_GUIDE.md', import.meta.url));
await Promise.all([
  writeFile(join(destination, 'verify-portability.html'), page),
  writeFile(join(destination, 'expected-results.json'), manifest + '\n'),
  writeFile(join(destination, 'OPERATOR-GUIDE.md'), operatorGuide),
  ...[...archives].map(async ([name, blob]) => writeFile(join(destination, name), new Uint8Array(await blob.arrayBuffer())))
]);
console.log(`Portability kit built for ${head}${dirty ? ' (changed checkout, rehearsal only)' : ''} at ${destination}`);
