'use strict';
/* Weekly audit, 28 December 2026. Guards three fixes:
   1. /discover-pyplot/ carries Twitter card tags and CollectionPage/ImageGallery
      + BreadcrumbList JSON-LD.
   2. The Excel Formula Fluency lesson has no unlabelled form controls.
   3. The 13 sitemap hub, tool and guide pages that had no structured data now
      carry JSON-LD that parses, with a BreadcrumbList and a URL equal to the
      page canonical.
   Source checks always run. Built-site checks scan public-site/ (the
   "npm run build:site" output) and are skipped when it is missing, unless
   REQUIRE_BUILT_SITE=1, which CI sets after building. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
let SITE_DIR = path.join(ROOT, 'public-site');
let isolatedSite = null;
const SITE = 'https://upskillsprint.com';

const DISCOVER = 'discover-pyplot/index.html';
const FLUENCY = 'lessons/power-bi-excel-sql/excel-formula-fluency.html';
const JSONLD_PAGES = [
  ['contact.html', 'ContactPage'],
  [DISCOVER, 'CollectionPage'],
  ['engineering-tools.html', 'CollectionPage'],
  ['engineering-tools/grade-specification-lookup/how-to-use/index.html', 'TechArticle'],
  ['privacy.html', 'WebPage'],
  ['request-topic.html', 'WebPage'],
  ['services.html', 'WebPage'],
  ['terms.html', 'WebPage'],
  ['tools/calculator-manual.html', 'TechArticle'],
  ['tools/engineering-statistics-calculator.html', 'WebApplication'],
  ['tools/material-specification-compliance-checker/how-to-use/index.html', 'TechArticle'],
  ['tools/steel-phase-explorer/how-to-use/index.html', 'TechArticle'],
  ['tools/unit-converter.html', 'WebApplication']
];

const openDoms = [];
function docOf(file) {
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'));
  openDoms.push(dom);
  return dom.window.document;
}
test.afterEach(() => {
  while (openDoms.length) openDoms.pop().window.close();
});

function graphsOf(doc) {
  return [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));
}

function nodesOf(graphs) {
  return graphs.flatMap((g) => (Array.isArray(g['@graph']) ? g['@graph'] : [g]));
}

function typesOf(node) {
  return [].concat(node['@type'] || []);
}

function metaContent(doc, selector) {
  const el = doc.querySelector(selector);
  return el ? el.getAttribute('content') : null;
}

/* Same rule as the weekly audit crawl: a control is labelled when it has
   aria-label, aria-labelledby, a wrapping <label>, or a <label for="id">. */
function unlabelledControls(doc) {
  const out = [];
  for (const el of doc.querySelectorAll('input, select, textarea')) {
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(el.getAttribute('type'))) continue;
    const id = el.getAttribute('id');
    const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.closest('label') ||
      (id && [...doc.querySelectorAll('label[for]')].some((l) => l.getAttribute('for') === id));
    if (!labelled) out.push(el.outerHTML.slice(0, 150));
  }
  return out;
}

function checkDiscover(file) {
  const doc = docOf(file);
  assert.equal(metaContent(doc, 'meta[name="twitter:card"]'), 'summary');
  assert.equal(metaContent(doc, 'meta[name="twitter:title"]'), metaContent(doc, 'meta[property="og:title"]'));
  assert.equal(metaContent(doc, 'meta[name="twitter:description"]'), metaContent(doc, 'meta[property="og:description"]'));
  assert.equal(metaContent(doc, 'meta[name="twitter:image"]'), metaContent(doc, 'meta[property="og:image"]'));
  const nodes = nodesOf(graphsOf(doc));
  const gallery = nodes.find((n) => typesOf(n).includes('ImageGallery'));
  assert.ok(gallery, 'ImageGallery node present');
  assert.ok(typesOf(gallery).includes('CollectionPage'), 'gallery is also a CollectionPage');
  assert.equal(gallery.url, doc.querySelector('link[rel="canonical"]').getAttribute('href'));
  const shown = [...doc.querySelectorAll('.gallery img')].map((img) => SITE + '/discover-pyplot/' + img.getAttribute('src'));
  assert.deepEqual(gallery.image.map((img) => img.contentUrl), shown, 'structured data lists the gallery images in page order');
  assert.ok(nodes.some((n) => typesOf(n).includes('BreadcrumbList')), 'BreadcrumbList present');
}

function checkJsonLd(file, expectedType) {
  const doc = docOf(file);
  const graphs = graphsOf(doc); // throws if any block is not valid JSON
  assert.ok(graphs.length >= 1, file + ' has JSON-LD');
  for (const g of graphs) assert.equal(g['@context'], 'https://schema.org');
  const nodes = nodesOf(graphs);
  const canonical = doc.querySelector('link[rel="canonical"]').getAttribute('href');
  const main = nodes.find((n) => typesOf(n).includes(expectedType));
  assert.ok(main, file + ' has a ' + expectedType + ' node');
  assert.equal(main.url, canonical, file + ' JSON-LD url equals the canonical');
  assert.ok(main.name && main.description, file + ' JSON-LD has name and description');
  const crumbs = nodes.find((n) => typesOf(n).includes('BreadcrumbList'));
  assert.ok(crumbs, file + ' has a BreadcrumbList');
  const items = crumbs.itemListElement;
  assert.equal(items[0].name, 'Home');
  assert.equal(items[items.length - 1].item, canonical, file + ' breadcrumb ends at the canonical');
  items.forEach((it, i) => assert.equal(it.position, i + 1));
}

/* Other tests restage the shared public-site/ directory while the full suite
   runs in parallel. Build an isolated copy for the ordinary test run. CI sets
   REQUIRE_BUILT_SITE=1 after a complete build and checks the actual output. */
test.before(async () => {
  if (process.env.REQUIRE_BUILT_SITE === '1' || !fs.existsSync(SITE_DIR)) return;
  const load = (name) => import(pathToFileURL(path.join(ROOT, 'scripts', name)).href);
  isolatedSite = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'audit1228-site-'));
  await (await load('stage-public-site.mjs')).stagePublicSite(ROOT, isolatedSite);
  await (await load('render-minitab-guide.mjs')).renderMinitabGuide(isolatedSite);
  await (await load('render-public-directories.mjs')).renderPublicDirectories(isolatedSite);
  await (await load('render-js-lessons.mjs')).renderJsLessons(isolatedSite);
  await (await load('build-code-finder-pages.mjs')).buildCodeFinderPages(isolatedSite);
  await (await load('build-sitemap.mjs')).buildSitemap(isolatedSite);
  SITE_DIR = isolatedSite;
});
test.after(() => {
  if (isolatedSite) fs.rmSync(isolatedSite, { recursive: true, force: true });
});

function builtSiteReady(t) {
  if (fs.existsSync(SITE_DIR)) return true;
  if (process.env.REQUIRE_BUILT_SITE === '1') assert.fail('public-site/ is missing; run npm run build:site first');
  t.skip('public-site/ not built');
  return false;
}

test('source: /discover-pyplot/ has Twitter card tags and ImageGallery JSON-LD', () => {
  checkDiscover(path.join(ROOT, DISCOVER));
});

test('source: Excel Formula Fluency has no unlabelled form controls', () => {
  assert.deepEqual(unlabelledControls(docOf(path.join(ROOT, FLUENCY))), []);
});

test('source: hub, tool and guide pages carry valid JSON-LD', () => {
  for (const [rel, type] of JSONLD_PAGES) {
    if (rel.startsWith('engineering-tools/')) continue; // generated; checked from the build below
    checkJsonLd(path.join(ROOT, rel), type);
  }
});

test('generated: Material Specification Lookup guide carries valid JSON-LD', () => {
  const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'audit1228-grade-'));
  try {
    execFileSync(process.execPath, ['scripts/build-grade-specification-lookup.mjs'], {
      cwd: ROOT, stdio: 'pipe', env: { ...process.env, GRADE_SPEC_OUTPUT_DIRECTORY: out }
    });
    checkJsonLd(path.join(out, 'how-to-use', 'index.html'), 'TechArticle');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('built site: every sitemap page has a Twitter card tag', (t) => {
  if (!builtSiteReady(t)) return;
  const sitemap = fs.readFileSync(path.join(SITE_DIR, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 100, 'sitemap lists pages');
  const missing = [];
  for (const loc of locs) {
    const rel = loc.replace(SITE, '').replace(/^\//, '');
    const candidates = rel === '' ? ['index.html'] : rel.endsWith('/') ? [rel + 'index.html'] : [rel + '.html', rel + '/index.html', rel];
    const file = candidates.map((c) => path.join(SITE_DIR, c)).find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
    if (!file) { missing.push(loc + ' (file not found)'); continue; }
    if (!docOf(file).querySelector('meta[name="twitter:card"]')) missing.push(loc);
  }
  assert.deepEqual(missing, []);
});

test('built site: the 13 hub, tool and guide pages carry valid JSON-LD', (t) => {
  if (!builtSiteReady(t)) return;
  for (const [rel, type] of JSONLD_PAGES) checkJsonLd(path.join(SITE_DIR, rel), type);
  checkDiscover(path.join(SITE_DIR, DISCOVER));
});

test('built site: Excel Formula Fluency has no unlabelled form controls', (t) => {
  if (!builtSiteReady(t)) return;
  assert.deepEqual(unlabelledControls(docOf(path.join(SITE_DIR, FLUENCY))), []);
});
