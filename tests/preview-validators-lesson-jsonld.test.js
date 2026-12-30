'use strict';
// The Spread Lab and Signal or Noise preview validators must accept the complete page that
// build:site produces (JSON-LD, seasonal and ticker scripts, skip link, app manifest) and
// still reject every other change.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const moduleUrl = name => pathToFileURL(path.join(ROOT, 'scripts', name)).href;
const helperUrl = moduleUrl('preview-expected-source.mjs');
const NETLIFY = '<div data-netlify-deploy-id="0123456789abcdef01234567" data-netlify-site-id="82c1a97f-bb8d-4e7b-8367-fe93d7ce1657" data-vcs="github" style="position:fixed"><script async src="/.netlify/scripts/cdp"></script></div>\n';
const MANIFEST = '<link rel="manifest" href="/app.webmanifest">\n<script defer src="/register-app.js"></script>\n';

const VALIDATORS = [
  { file: 'validate-spread-lab.cjs', lesson: 'lessons/statistics/variance-covariance-correlation-and-coefficient-of-variation.html', netlify: 'NETLIFY_DEPLOYMENT_BLOCK', normalise: 'reviewedSource', arg: 'LESSON' },
  { file: 'validate-signal-noise.cjs', lesson: 'lessons/lean-six-sigma/signal-or-noise-arl-nelson-rules-control-limit-design.html', netlify: 'injected', normalise: 'reviewed', arg: 'FILE' }
];

// Extract the actual comparison code that the browser validator runs.
function validatorFunctions(v, html) {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', v.file), 'utf8');
  const line = name => {
    const declaration = src.split('\n').find(l => new RegExp('^const ' + name + ' ?=').test(l));
    assert(declaration, v.file + ' declares ' + name);
    return declaration;
  };
  const code = [line(v.netlify), line(v.normalise), line('stagedSource')].join('\n');
  return new Function('ROOT', 'html', v.arg, 'require', 'path', 'return (async () => { ' + code + '\nreturn { strip: ' + v.normalise + ', expected: await stagedSource() }; })()')(ROOT, html, v.lesson, require, path);
}

// Build the served pages with the build injectors, in an isolated directory.
let buildPromise;
function builtLessons() {
  buildPromise ??= (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uss-preview-'));
    const site = path.join(dir, 'public-site');
    try {
      for (const v of VALIDATORS) {
        const target = path.join(site, v.lesson);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(ROOT, v.lesson), target);
      }
      const { injectLessonJsonLdAll } = await import(moduleUrl('inject-lesson-jsonld.mjs'));
      const { injectSeasonalEffects } = await import(moduleUrl('inject-seasonal-effects.mjs'));
      const { injectSiteTicker } = await import(moduleUrl('inject-site-ticker.mjs'));
      const { injectSkipLinks } = await import(moduleUrl('inject-skip-link.mjs'));
      const log = console.log;
      try {
        console.log = () => {};
        await injectLessonJsonLdAll(site);
        await injectSeasonalEffects(site);
        await injectSiteTicker(site);
        await injectSkipLinks(site);
      } finally {
        console.log = log;
      }
      // The manifest injector always writes to its own repository's public-site directory.
      fs.mkdirSync(path.join(dir, 'scripts'));
      const manifest = path.join(dir, 'scripts', 'inject-app-manifest.mjs');
      fs.copyFileSync(path.join(ROOT, 'scripts', 'inject-app-manifest.mjs'), manifest);
      const output = execFileSync(process.execPath, [manifest], { encoding: 'utf8' });
      assert.match(output, /Added app manifest to 2 pages\./);
      return Object.fromEntries(VALIDATORS.map(v => [v.lesson, fs.readFileSync(path.join(site, v.lesson), 'utf8')]));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  })();
  return buildPromise;
}

for (const v of VALIDATORS) {
  test(v.file + ': a preview of the staged lesson (with injected JSON-LD) passes, any other change fails', async () => {
    const { expectedPreviewSource } = await import(helperUrl);
    const source = fs.readFileSync(path.join(ROOT, v.lesson), 'utf8');
    const withJsonLd = expectedPreviewSource(source, v.lesson);
    // These lessons carry no hand-written LearningResource graph, so the build adds one.
    assert.notEqual(withJsonLd, source, 'build:site injects JSON-LD into this lesson');
    assert.match(withJsonLd, /<script type="application\/ld\+json">[^<]*LearningResource[^<]*<\/script>\n<\/head>/);

    const { strip, expected } = await validatorFunctions(v, source);
    const built = (await builtLessons())[v.lesson];
    assert.equal(expected, built, 'expected page equals the output of the build injectors');
    const served = built.replace(/<\/body>/, () => NETLIFY + '</body>');
    assert.equal(strip(served), expected, 'served preview reduces to the staged source');
    assert.equal(strip(built + NETLIFY), expected, 'Netlify block at the end of the response is ignored');
    assert.equal(strip(built), expected, 'build output without a Netlify block also matches');
    assert.notEqual(strip(served), source, 'comparing with the raw source would fail (the old bug)');

    const tampered = served.replace('"@type":"LearningResource"', () => '"@type":"LearningResource","teaches":"x"');
    assert.notEqual(tampered, served);
    assert.notEqual(strip(tampered), expected, 'a changed JSON-LD block is still caught');
    const extra = served.replace('</head>', () => '<script src="/other.js"></script>\n</head>');
    assert.notEqual(strip(extra), expected, 'other added tags are still caught');
  });

  test(v.file + ': requires the exact site-wide build injections and rejects missing, altered or duplicated ones', async () => {
    const source = fs.readFileSync(path.join(ROOT, v.lesson), 'utf8');
    const { strip, expected } = await validatorFunctions(v, source);
    const built = (await builtLessons())[v.lesson];
    const seasonal = '<script src="/seasonal-effects.js" defer></script>\n';
    const ticker = '<script src="/site-ticker.js" defer></script>\n';
    const style = built.match(/<style id="uss-skip-link-style">[^<]*<\/style>\n/)[0];
    const skip = built.match(/\n<a class="uss-skip-link" href="#[^"]+">Skip to main content<\/a>/)[0];
    const cases = {
      'missing manifest and registration script': [MANIFEST, ''],
      'missing manifest link': ['<link rel="manifest" href="/app.webmanifest">\n', ''],
      'missing registration script': ['<script defer src="/register-app.js"></script>\n', ''],
      'altered manifest link': ['href="/app.webmanifest"', 'href="/other.webmanifest"'],
      'altered registration script': ['src="/register-app.js"', 'src="/other-app.js"'],
      'duplicated manifest': [MANIFEST, MANIFEST + MANIFEST],
      'missing skip-link style': [style, ''],
      'altered skip-link style': ['id="uss-skip-link-style">', 'id="uss-skip-link-style">body{display:none}'],
      'missing skip link': [skip, ''],
      'missing seasonal script': [seasonal, ''],
      'missing ticker script': [ticker, ''],
      'changed lesson content': ['</main>', '<p>Unexpected lesson change</p></main>'],
      'unverified Netlify block': ['</body>', NETLIFY.replace('82c1a97f-bb8d-4e7b-8367-fe93d7ce1657', '00000000-0000-0000-0000-000000000000') + '</body>']
    };
    for (const [name, [from, to]] of Object.entries(cases)) {
      assert(built.includes(from), name + ': original text exists');
      const changed = built.replace(from, () => to) + NETLIFY;
      assert.notEqual(strip(changed), expected, name + ' must fail');
    }
    const misplaced = built.replace(MANIFEST, () => '').replace('</body>', () => MANIFEST + '</body>');
    assert.notEqual(strip(misplaced), expected, 'manifest tags in the wrong place must fail');
  });

  test(v.file + ': compares the preview with the staged source, never the raw source', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', v.file), 'utf8');
    assert.match(src, /scripts\/preview-expected-source\.mjs/);
    assert.match(src, /expectedBuiltPreviewSource\(html, ?(LESSON|FILE)\)/);
    const previewBlock = src.slice(src.indexOf('preview+ROUTE') - 400, src.indexOf('preview+ROUTE') + 900);
    assert.doesNotMatch(previewBlock, /\)===html|hash\(html\)/, 'preview check must not compare with the raw source');
  });
}

test('preview expectation follows the injection order of build:site', () => {
  const command = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts['build:site'];
  const steps = command.split('&&').map(step => step.trim());
  const first = steps.indexOf('node scripts/inject-lesson-jsonld.mjs');
  assert(first >= 0);
  assert.deepEqual(steps.slice(first), [
    'node scripts/inject-lesson-jsonld.mjs',
    'node scripts/inject-seasonal-effects.mjs',
    'node scripts/inject-site-ticker.mjs',
    'node scripts/inject-skip-link.mjs',
    'node scripts/inject-app-manifest.mjs'
  ], 'when build:site changes its final injections, update scripts/preview-expected-source.mjs');
});

test('expectedPreviewSource leaves a lesson with its own LearningResource graph unchanged', async () => {
  const { expectedPreviewSource } = await import(helperUrl);
  const own = fs.readFileSync(path.join(ROOT, 'lessons/lean-six-sigma/dmaic-in-10-minutes.html'), 'utf8');
  assert(own.includes('LearningResource'));
  assert.equal(expectedPreviewSource(own, 'lessons/lean-six-sigma/dmaic-in-10-minutes.html'), own);
});
