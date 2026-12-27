'use strict';
/* The public contact address is hello@upskillsprint.com. The old Gmail address
   must not return anywhere a visitor, crawler or no-JS reader can see it:
   not in staged HTML, and not inside the gzip+base64 lesson payloads that the
   build decodes into pages (chi-square payload.js, SQL lesson .tmp parts).

   - "built site" test: scans public-site/ (the `npm run build:site` output).
     Skipped when public-site/ is missing, unless REQUIRE_BUILT_SITE=1, which
     CI sets after building so a missing build can never pass silently.
   - "sources" test: always runs; decodes the encoded payloads from the repo. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(ROOT, 'public-site');
const LEGACY = /skillsprintconsulting@gmail\.com/i;
const TEXT_FILE = /\.(html?|js|mjs|json|txt|xml|css|md|webmanifest)$/i;
const ENCODED = /['"`]([A-Za-z0-9+/=]{200,})['"`]/g;

/* Paths (relative to the scanned root, forward slashes) where the legacy
   address may legitimately remain, each with the reason. Keep this empty
   unless the address is genuinely required there. */
const ALLOW_LIST = new Map([]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/* Decode gzip+base64 blobs (the loader-lesson payloads) so their text is checked too. */
function decodedBlobs(text) {
  const blobs = [];
  for (const match of text.matchAll(ENCODED)) {
    if (!match[1].startsWith('H4sI')) continue;
    try { blobs.push(zlib.gunzipSync(Buffer.from(match[1], 'base64')).toString('latin1')); } catch (error) { /* not gzip */ }
  }
  return blobs;
}

function findLegacy(root, files) {
  const hits = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (ALLOW_LIST.has(rel)) continue;
    const text = fs.readFileSync(file, 'latin1');
    if (LEGACY.test(text) || decodedBlobs(text).some(blob => LEGACY.test(blob))) hits.push(rel);
  }
  return hits.sort();
}

test('the built public site never shows the legacy Gmail contact address', (t) => {
  if (!fs.existsSync(SITE)) {
    assert.notEqual(process.env.REQUIRE_BUILT_SITE, '1', 'public-site/ is missing: run npm run build:site first');
    t.skip('public-site/ not built; run npm run build:site, or set REQUIRE_BUILT_SITE=1 to make this required');
    return;
  }
  const files = walk(SITE).filter(file => TEXT_FILE.test(file));
  assert.ok(files.length > 300, 'the built site should contain its pages (found ' + files.length + ' text files)');
  assert.deepEqual(findLegacy(SITE, files), [],
    'replace skillsprintconsulting@gmail.com with hello@upskillsprint.com in the source of these built files');
});

test('encoded lesson payloads in the repo do not carry the legacy Gmail contact address', () => {
  const payloads = walk(path.join(ROOT, 'assets', 'lessons')).filter(file => /payload\.js$/.test(file));
  assert.ok(payloads.length >= 1, 'expected at least the chi-square payload.js');
  assert.deepEqual(findLegacy(ROOT, payloads), []);

  // The SQL lesson is built from a base64 gzip tar split over four parts.
  const parts = [1, 2, 3, 4].map(n => path.join(ROOT, '.tmp', `sql-lesson.part${n}`));
  if (parts.every(file => fs.existsSync(file))) {
    const tar = zlib.gunzipSync(Buffer.from(parts.map(file => fs.readFileSync(file, 'utf8').trim()).join(''), 'base64'));
    assert.equal(LEGACY.test(tar.toString('latin1')), false, '.tmp/sql-lesson.part* still contains the legacy address');
  }
});
