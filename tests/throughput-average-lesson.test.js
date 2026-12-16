'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const SLUG = 'which-average-belongs-in-a-throughput-report';
const LESSON = `lessons/statistics/${SLUG}.html`;
const URL_PATH = `/lessons/statistics/${SLUG}`;
const TITLE = 'Which Average Belongs in a Throughput Report?';
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const html = read(LESSON);
const guide = read('docs/LESSON_CREATION_GUIDE.md');
const doc = new JSDOM(html).window.document; // structure checks only, no scripts
const meta = JSON.parse(html.match(/<!-- UPSKILLSPRINT_LESSON_META\s*([\s\S]*?)-->/)[1]);
const guideBlock = heading => guide.split(heading)[1].match(/```html\n([\s\S]*?)\n```/)[1].trim();
const words = el => el.textContent.trim().split(/\s+/).filter(Boolean).length;
const nums = s => s.split(',').map(Number);
const sum = a => a.reduce((x, y) => x + y, 0);
const near = (a, b, msg) => assert(Math.abs(a - b) < 1e-6, `${msg || ''} ${a} vs ${b}`);

// Reference arithmetic, computed here independently of the page.
const arithmetic = r => sum(r) / r.length;
const harmonic = r => r.length / sum(r.map(v => 1 / v));
const geometric = v => v.reduce((x, y) => x * y, 1) ** (1 / v.length);
// Typeset equations are LaTeX in the source: \frac{units}{hours} = rate.
const fracTex = (units, hours, rate, sign = '=') => `\\frac{${units}\\ \\text{units}}{${hours}\\ \\text{hours}} ${sign} ${rate}\\ \\text{units per hour}`;
const throughput = (rates, hours) => sum(rates.map((r, i) => r * hours[i])) / sum(hours);

function live(hash = '') {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, url: `https://upskillsprint.com${URL_PATH}${hash}` });
  const d = dom.window.document;
  dom.window.requestAnimationFrame = () => 0; // jsdom has no animation clock; tests that play the line supply one
  return {
    window: dom.window, d, errors,
    set(id, value) { const el = d.getElementById(id); el.value = value; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); },
    text: id => d.getElementById(id).textContent
  };
}

test('metadata, head and SEO follow the lesson guide', () => {
  assert(html.startsWith('<!DOCTYPE html>\n<html lang="en">\n<!-- UPSKILLSPRINT_LESSON_META'));
  assert.equal(meta.slug, SLUG);
  assert.equal(meta.title, TITLE);
  assert.equal(meta.category_slug, 'statistics');
  assert.equal(meta.level, 'Beginner');
  assert.equal(meta.access_level, 'public');
  assert.equal(meta.suggested_github_path, LESSON);
  assert(new Set(meta.search_keywords).size >= 5);
  assert.equal(doc.title, `${TITLE} | UpSkill Sprint`);
  assert(doc.title.length <= 65);
  const desc = doc.querySelector('meta[name="description"]').content;
  assert(desc.length >= 120 && desc.length <= 160, String(desc.length));
  assert.equal(doc.querySelector('meta[property="og:description"]').content, desc);
  assert.equal(doc.querySelector('meta[property="og:title"]').content, doc.title);
  const canonical = `https://upskillsprint.com${URL_PATH}`;
  assert.equal(doc.querySelector('link[rel="canonical"]').href, canonical);
  assert.equal(doc.querySelector('meta[property="og:url"]').content, canonical);
  const teaser = doc.querySelector('meta[name="upskill:email-teaser"]').content;
  assert(teaser.length >= 40 && teaser.length <= 160 && !/[<>!]|https?:/.test(teaser));
  const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const resource = ld.find(n => n['@type'] === 'LearningResource');
  assert.deepEqual([resource.name, resource.description, resource.url, resource.educationalLevel], [TITLE, desc, canonical, 'Beginner']);
  assert.equal(ld.find(n => n['@type'] === 'BreadcrumbList').itemListElement[2].item, canonical);
  assert(html.includes('<script defer src="/assets/js/math.js"></script>'));
  assert(html.indexOf('/lessons-theme.css') < html.indexOf('<style id="tpa-style">'));
});

test('canonical chrome, one main and h1, heading order and unique ids', () => {
  assert.equal(html.match(/<input type="checkbox" id="mnav-check"[\s\S]*?<\/header>/)[0].trim(), guideBlock('### 4.1 Header'));
  assert.equal(html.match(/<footer class="site">[\s\S]*?<\/footer>/)[0].trim(), guideBlock('### 4.2 Footer'));
  assert(html.includes(guideBlock('### 7.1 Quiz styles')));
  assert(html.includes(guideBlock('### 7.3 Quiz grader')));
  assert.equal(doc.querySelectorAll('main').length, 1);
  assert.equal(doc.querySelectorAll('h1').length, 1);
  assert.equal(doc.querySelector('main#lesson-content h1').textContent, TITLE);
  assert.deepEqual({ ...doc.body.dataset }, { lessonPage: 'true', category: 'statistics', level: 'beginner', interactive: 'true', lessonType: 'general' });
  assert(!doc.querySelector('#lesson-progress-widget'));
  let prev = 1;
  for (const h of doc.querySelectorAll('main h1, main h2, main h3, main h4')) {
    assert(Number(h.tagName[1]) <= prev + 1, `heading level skipped at ${h.textContent}`);
    prev = Number(h.tagName[1]);
  }
  const ids = [...doc.querySelectorAll('[id]')].map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of doc.querySelectorAll('main a[href^="#"]')) assert(doc.getElementById(a.getAttribute('href').slice(1)), a.getAttribute('href'));
  assert.equal([...doc.querySelectorAll('style')].at(-1).id, `${SLUG}-dark-overrides`);
  for (const w of doc.querySelectorAll('.table-scroll')) assert(w.getAttribute('tabindex') === '0' && w.getAttribute('role') === 'region' && w.getAttribute('aria-label'));
  for (const el of doc.querySelectorAll('main input:not([type="radio"])')) assert(doc.querySelector(`label[for="${el.id}"]`), `${el.id} has a label`);
});

test('lesson CSS is namespaced, scoped and themed in both modes', () => {
  const light = doc.getElementById('tpa-style').textContent;
  const dark = doc.getElementById(`${SLUG}-dark-overrides`).textContent;
  const tokens = css => [...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]);
  for (const name of tokens(light + dark)) assert(name.startsWith('--lesson-tpa-'), name);
  assert.deepEqual([...new Set(tokens(dark))].sort(), [...new Set(tokens(light))].sort(), 'every token has a dark value');
  const rules = light.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^\n]*/g, '').replace(/\{[^{}]*\}/g, '\n');
  for (const sel of rules.split(/[\n,]/).map(s => s.trim()).filter(Boolean)) {
    if (sel.startsWith('@media') || sel === '}') continue;
    assert.match(sel, /#lesson-content/, `selector not scoped: ${sel}`);
  }
  assert(!/(?:fill|stroke)="#/.test(doc.querySelector('main').innerHTML), 'SVG colours come from classes');
});

test('catalog entry, access SQL, CI list, sitemap and related links', () => {
  const library = read('chi-square-lesson-library.js');
  const entry = library.split(`path: '${URL_PATH}'`);
  assert.equal(entry.length, 2, 'registered once');
  const tail = entry[1].split('},')[0];
  for (const bit of ["topic: 'statistics'", "level: 'beginner'", "interactive: 'true'", `<span>${meta.estimated_minutes} min</span>`, `title: '${TITLE}'`, `description: '${meta.card_description}'`]) assert(tail.includes(bit), bit);
  assert(library.includes("marker: 'data-beyond-the-bell',"));
  const sql = read('supabase/public-throughput-average-access.sql');
  assert(sql.includes(`('lesson:${URL_PATH}', 'public', '${TITLE}', true, now())`));
  assert(!/\b(create|alter|drop|grant)\b/i.test(sql));
  assert(read('.github/workflows/lesson-search-validation.yml').includes('tests/throughput-average-lesson.test.js'));
  assert(read('sitemap.xml').includes(`<loc>https://upskillsprint.com${URL_PATH}</loc>`));
  const items = doc.querySelectorAll('.related-lessons li').length;
  assert(items >= 3 && items <= 5);
  const links = [...doc.querySelectorAll('.related-lessons a')].map(a => a.getAttribute('href'));
  assert(links.includes('/lessons/data-analytics/statistical-transformations#why-transform'));
  for (const href of links) {
    const [page, hash] = href.split('#');
    const file = path.join(ROOT, `${page}.html`);
    assert(fs.existsSync(file), href);
    if (hash) assert(new JSDOM(fs.readFileSync(file, 'utf8')).window.document.getElementById(hash), `${href} has a target`);
  }
});

test('poster, charts and worked numbers all agree with units over hours', () => {
  const poster = doc.getElementById('tpa-poster');
  const rates = nums(poster.dataset.rates);
  assert.deepEqual(rates, [20, 60]);
  const shown = [...poster.querySelectorAll('.tpa-duo li')].map(li => {
    const hours = nums(li.dataset.hours), avg = throughput(rates, hours);
    assert.equal(parseFloat(li.querySelector('.tpa-big').textContent), avg);
    assert.equal(li.querySelector('.tpa-duo-sum').textContent, `\\(\\dfrac{${avg * sum(hours)}\\ \\text{units}}{${sum(hours)}\\ \\text{hours}} = ${avg}\\)`);
    return avg;
  });
  assert.deepEqual(shown, [arithmetic(rates), throughput(rates, [3, 2]), harmonic(rates)].map(v => Math.round(v * 1e9) / 1e9));
  assert.deepEqual([...poster.querySelectorAll('.tpa-duo-mean')].map(n => n.textContent), ['Arithmetic mean', 'Weighted arithmetic mean', 'Harmonic mean']);
  assert.deepEqual([...doc.querySelectorAll('#tpa-means .tpa-mean h3')].map(n => n.textContent), ['Arithmetic mean', 'Weighted arithmetic mean', 'Harmonic mean']);
  // Each row of the summary table ends with the average the totals give.
  const when = [...doc.querySelectorAll('#tpa-when-table tbody tr')].map(tr => [tr.cells[0].textContent, Number(tr.cells[2].textContent.match(/= ([\d.]+)\\\)$/)[1])]);
  assert.deepEqual(when, [['Arithmetic', 40], ['Weighted arithmetic', 36], ['Harmonic', 30], ['Geometric', 1.2]]);


  // Growth: the geometric mean lands on the actual end point, the arithmetic mean overshoots.
  const growth = doc.querySelector('svg[data-geometric]').dataset;
  const actual = nums(growth.actual), factors = [actual[1] / actual[0], actual[2] / actual[1]];
  assert.deepEqual(actual, [50, 80, 72]);
  near(factors[0], 1.6); near(factors[1], 0.9); near(geometric(factors), 1.2); near(arithmetic(factors), 1.25);
  nums(growth.geometric).forEach((v, i) => near(v, 50 * geometric(factors) ** i));
  nums(growth.arithmetic).forEach((v, i) => near(v, 50 * arithmetic(factors) ** i));
  assert.match(doc.getElementById('tpa-growth').textContent, /50 \\times 1\.25\^\{2\} &\\approx 78\.1/);

  const runs = doc.querySelectorAll('svg[data-average]');
  assert.equal(runs.length, 3);
  for (const svg of runs) {
    const hours = nums(svg.dataset.hours), avg = throughput(rates, hours);
    assert.deepEqual(nums(svg.dataset.units), rates.map((r, i) => r * hours[i]));
    near(Number(svg.dataset.average), avg);
    assert.equal(svg.querySelector('.tpa-avg-l').textContent, `${avg}/h`);
    assert(svg.closest('figure').querySelector('figcaption .tpa-math').textContent.includes(fracTex(sum(nums(svg.dataset.units)), sum(hours), avg)));
    // Geometry to scale: block area is proportional to units, and the area under the average line matches.
    const blocks = [...svg.querySelectorAll('rect')].map(r => Number(r.getAttribute('width')) * Number(r.getAttribute('height')));
    assert(Math.abs(blocks[0] / blocks[1] - nums(svg.dataset.units)[0] / nums(svg.dataset.units)[1]) < 1e-3);
    const line = svg.querySelector('.tpa-avg');
    const under = (line.getAttribute('x2') - line.getAttribute('x1')) * (202 - line.getAttribute('y1'));
    assert(Math.abs(under / sum(blocks) - 1) < 1e-3, 'the average line covers the same area as the blocks');
  }
  const minutes = nums(doc.querySelector('[data-minutes]').dataset.minutes);
  assert.deepEqual(minutes, rates.map(r => 60 / r));
  assert.equal(60 / arithmetic(minutes), 30);

  // The two setups where no mean works.
  const cases = [...doc.querySelectorAll('#tpa-cases .tpa-case-num')].map(n => parseFloat(n.textContent));
  assert.deepEqual(cases, [sum(rates), Math.min(...rates)]);

  for (const svg of doc.querySelectorAll('main svg[role="img"]')) {
    assert(svg.querySelector('title').textContent && svg.querySelector('desc').textContent);
    for (const id of svg.getAttribute('aria-labelledby').split(' ')) assert(svg.querySelector(`#${id}`));
  }
  assert.equal(doc.querySelectorAll('main svg[role="img"]').length, 8);
});

test('Excel sheet, formulas and Minitab results match the worked run', () => {
  const rows = [...doc.querySelectorAll('#tpa-sheet tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => Number(td.textContent)));
  const [rate, hours, units] = [0, 1, 2].map(i => rows.map(r => r[i]));
  assert.deepEqual(units, rate.map((r, i) => r * hours[i]));
  const expected = {
    '=SUM(D2:D3)/SUM(C2:C3)': sum(units) / sum(hours), '=HARMEAN(B2:B3)': harmonic(rate),
    '=SUMPRODUCT(B2:B3,C2:C3)/SUM(C2:C3)': throughput(rate, hours), '=AVERAGE(B2:B3)': arithmetic(rate)
  };
  const shown = [...doc.querySelectorAll('#tpa-formulas tbody tr')];
  assert.equal(shown.length, 4);
  for (const tr of shown) near(Number(tr.cells[1].textContent), expected[tr.cells[0].textContent], tr.cells[0].textContent);
  const impl = doc.getElementById('tpa-impl-details').textContent;
  for (const bit of ['Calc → Calculator', 'SUM(C4)/SUM(C3)', 'SUM(C2*C3)/SUM(C3)', 'N(C2)/SUM(1/C2)', 'GMEAN(C6)', '=GEOMEAN(F2:F3)-1', 'Stat → Basic Statistics → Display Descriptive Statistics']) assert(impl.includes(bit), bit);
  // The uneven-hours follow-up and the weight-by-units trap.
  assert.match(impl, /Change C3 to 2 and D3 to 120\. The totals and SUMPRODUCT both move to 36/);
  assert.equal(throughput(rate, [3, 2]), 36);
  assert.equal(((60 * 20 + 120 * 60) / 180).toFixed(1), '46.7');
  assert(impl.includes('\\approx 46.7'));
  assert(impl.includes('\\(30 < 34.6 < 40\\)'));
  assert.equal(geometric([20, 60]).toFixed(1), '34.6');
});

test('run-plan lab: every plan and slider extreme equals independent arithmetic', () => {
  const p = live();
  const svg = p.d.getElementById('tpa-lab-chart');
  const press = plan => p.d.querySelector(`[data-plan="${plan}"]`).click();
  // The dashed average line must never strike through a station name or a units label.
  const clear = () => {
    const y = Number(svg.querySelector('.tpa-avg').getAttribute('y1'));
    for (const t of svg.querySelectorAll('.tpa-strong, .tpa-u')) {
      const base = Number(t.getAttribute('y'));
      assert(y > base + 2 || y < base - 9, `average line at ${y} crosses "${t.textContent}" at ${base}`);
    }
  };
  const matches = () => ['arithmetic', 'weighted', 'harmonic'].filter(m => p.d.getElementById(`tpa-m-${m}`).classList.contains('is-match'));
  assert(p.text('tpa-eq').includes(fracTex(80, 2, 40)));
  assert.deepEqual(matches(), ['arithmetic', 'weighted']);
  press('units');
  assert(p.text('tpa-eq').includes(fracTex(120, 4, 30)));
  assert.deepEqual(matches(), ['weighted', 'harmonic']);
  assert.match(p.text('tpa-verdict'), /Station A is slower/);
  press('mix');
  assert(p.text('tpa-eq').includes(fracTex(180, 5, 36)));
  assert.deepEqual(matches(), ['weighted']);
  assert.match(p.text('tpa-verdict'), /Weight each rate by its hours/);

  for (const a of [5, 10, 15, 20, 35, 100]) for (const b of [5, 60, 100]) {
    p.set('tpa-rate-a', a); p.set('tpa-rate-b', b);
    for (const q of [0.5, 1, 8]) {
      press('time'); p.set('tpa-time', q);
      near(Number(svg.dataset.rate), throughput([a, b], [q, q]));
      near(Number(svg.dataset.rate), arithmetic([a, b])); clear();
      press('mix'); p.set('tpa-mix-a', q); p.set('tpa-mix-b', 8);
      near(Number(svg.dataset.rate), throughput([a, b], [q, 8])); clear();
    }
    for (const u of [20, 60, 120]) {
      press('units'); p.set('tpa-units', u);
      near(Number(svg.dataset.rate), throughput([a, b], [u / a, u / b]));
      near(Number(svg.dataset.rate), harmonic([a, b])); clear();
    }
    if (a === b) { assert.deepEqual(matches(), ['arithmetic', 'weighted', 'harmonic']); assert.match(p.text('tpa-verdict'), /every mean agrees/); }
    assert(matches().includes('weighted'), 'weighting by hours always matches the totals');
    for (const r of svg.querySelectorAll('rect')) assert(Number(r.getAttribute('x')) + Number(r.getAttribute('width')) <= 312.02 && Number(r.getAttribute('y')) >= 41.99);
  }
  // Uneven hours that happen to make equal units are the harmonic case, and the lab says so.
  p.set('tpa-rate-a', 20); p.set('tpa-rate-b', 60); press('mix'); p.set('tpa-mix-a', 3); p.set('tpa-mix-b', 1);
  assert.deepEqual(matches(), ['weighted', 'harmonic']);
  // 5 and 20 for 2 h and 1 h land on the geometric mean by luck; the lab must not recommend it.
  p.set('tpa-rate-a', 5); p.set('tpa-rate-b', 20); p.set('tpa-mix-a', 2); p.set('tpa-mix-b', 1);
  near(Number(svg.dataset.rate), geometric([5, 20]));
  assert.match(p.text('tpa-m-geometric'), /^Geometric mean 10✗ Not for rates$/);
  p.d.getElementById('tpa-lab-reset').click();
  assert(p.text('tpa-eq').includes(fracTex(80, 2, 40)));
  assert.equal(p.d.querySelector('[data-plan="time"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(p.errors, []);
});

test('production line: boxes, clock and average match the three cards at every moment', () => {
  const p = live();
  const runs = { time: [1, 1, 40, 'arithmetic'], mix: [3, 2, 36, 'weighted arithmetic'], units: [3, 1, 30, 'harmonic'] };
  for (const [plan, [a, b, rate, mean]] of Object.entries(runs)) {
    const card = p.d.querySelector(`[data-live="${plan}"]`);
    card.click();
    assert.equal(card.getAttribute('aria-pressed'), 'true');
    assert(card.parentNode.classList.contains('is-live'));
    assert.equal(p.d.querySelectorAll('.tpa-duo li.is-live').length, 1);
    assert.equal(Number(p.d.getElementById('tpa-live-time').max), a + b);
    for (let h = 0; h <= a + b + 1e-9; h += 0.25) {
      p.set('tpa-live-time', h);
      const units = 20 * Math.min(h, a) + 60 * Math.max(0, h - a);
      assert.equal(Number(p.d.getElementById('tpa-sc-boxes').dataset.made), Math.floor(units / 5 + 1e-9), `${plan} at ${h} h`);
      assert.equal(Number(p.text('tpa-live-u-v')), units);
      if (h) assert(Math.abs(Number(p.text('tpa-live-r-v')) - units / h) <= 0.05 + 1e-9);
      for (const g of p.d.querySelectorAll('#tpa-sc-boxes g')) {
        const [x, y] = g.getAttribute('transform').match(/[\d.]+/g).map(Number);
        assert(x >= 90 && x <= 404 && y >= 130 && y <= 148, `box at ${x},${y}`);
      }
      const xs = [...p.d.querySelectorAll('#tpa-sc-boxes g')].filter(g => g.firstChild.getAttribute('class') === 'tpa-box-b').map(g => Number(g.getAttribute('transform').match(/[\d.]+/)[0])).sort((m, n) => m - n);
      for (let i = 1; i < xs.length; i++) assert(xs[i] - xs[i - 1] > 16, 'boxes never overlap');
      const on = [...p.d.querySelectorAll('.tpa-sc-st.is-on')].map(n => n.id);
      assert.deepEqual(on, h === 0 || h === a + b ? [] : h < a ? ['tpa-sc-a'] : ['tpa-sc-b']);
    }
    assert.equal(p.text('tpa-live-r-v'), String(rate));
    assert.match(p.text('tpa-live-msg'), new RegExp(`Done\\. That is the ${mean} mean`));
    assert(p.text('tpa-live-eq').includes(fracTex(rate * (a + b), a + b, rate)));
  }
  assert.deepEqual(p.errors, []);
});

test('production line: Play, Pause, Restart and Double speed, and it waits for reduced motion', () => {
  const p = live();
  const frames = [];
  p.window.requestAnimationFrame = cb => { frames.push(cb); return frames.length; };
  const click = id => p.d.getElementById(id).click();
  let clock = 0;
  const run = seconds => { for (let i = 0; i < seconds * 20 && frames.length; i++) { clock += 50; frames.splice(0).forEach(cb => cb(clock)); } };
  const hours = () => Number(p.text('tpa-live-h-v'));
  assert.equal(p.text('tpa-live-play'), 'Play');
  click('tpa-live-play');
  assert.equal(p.text('tpa-live-play'), 'Pause');
  run(5);
  assert(Math.abs(hours() - 1) <= 0.1, `one hour takes five seconds: ${hours()}`);
  click('tpa-live-play');
  const held = hours(); run(5);
  assert.equal(hours(), held, 'Pause holds the clock');
  click('tpa-live-again'); click('tpa-live-fast');
  run(3);
  assert(Math.abs(hours() - 1.2) <= 0.1, `double speed: ${hours()}`);
  run(30);
  assert.equal(p.text('tpa-live-play'), 'Play again', 'stops by itself at the end of the run');
  assert.equal(p.d.querySelectorAll('#tpa-sc-boxes g').length, 0, 'every box reached the dock');
  assert.equal(frames.length, 0);
  // Auto-start happens only in view, and never with reduced motion.
  const script = doc.getElementById('tpa-script').textContent;
  assert(script.includes('prefers-reduced-motion: reduce') && script.includes("!calm && 'IntersectionObserver' in window"));
});

test('show-your-work: the mean stays locked until units and hours are right', () => {
  const p = live();
  const get = id => p.d.getElementById(id);
  const means = [...p.d.querySelectorAll('[data-mean]')];
  const enter = (u, h) => { get('tpa-p-units').value = u; get('tpa-p-hours').value = h; get('tpa-p-check').click(); };
  const pick = m => p.d.querySelector(`[data-mean="${m}"]`).click();
  const runs = [[[4, 4], 'arithmetic'], [[6, 2], 'harmonic'], [[2, 6], 'weighted']];
  assert(means.every(b => b.disabled));
  enter('', '');
  assert.match(get('tpa-p-feedback').textContent, /Fill in both boxes/);
  runs.forEach(([hours, answer], i) => {
    const units = throughput([10, 30], hours) * sum(hours);
    if (i === 1) { enter(units, 99); assert(means.every(b => b.disabled)); assert.match(get('tpa-p-feedback').textContent, /The hours are off/); }
    enter(units, sum(hours));
    assert(means.every(b => !b.disabled));
    assert(get('tpa-p-feedback').textContent.includes(`${units}\\ \\text{pipes}}{${sum(hours)}\\ \\text{hours}} = ${throughput([10, 30], hours)}\\ \\text{pipes per hour}`));
    // Weighting by hours is never marked wrong; the lesson points to the shortcut instead.
    if (i === 0) { pick('weighted'); assert.match(get('tpa-p-feedback').textContent, /That works too/); assert(get('tpa-p-next').hidden); }
    if (i === 2) { pick('arithmetic'); assert.match(get('tpa-p-feedback').textContent, /Not the arithmetic mean/); assert(get('tpa-p-next').hidden); }
    pick(answer);
    assert.match(get('tpa-p-feedback').textContent, /Right/);
    assert.equal(get('tpa-p-next').hidden, i === 2);
    if (i < 2) get('tpa-p-next').click();
  });
  assert.match(get('tpa-p-score').textContent, /^1 of 3/);
  get('tpa-p-reset').click();
  assert.match(get('tpa-p-num').textContent, /Run 1 of 3/);
  assert.match(get('tpa-p-score').textContent, /^0 of 3/);
  assert(means.every(b => b.disabled));
  assert.equal(arithmetic([10, 30]), 20); near(harmonic([10, 30]), 15); assert.equal(throughput([10, 30], [2, 6]), 25);
});

test('Statistics Implementation is a closed dropdown with four parts that opens from links', () => {
  const panel = doc.getElementById('tpa-impl-details');
  assert(!panel.hasAttribute('open'));
  assert(panel.querySelector('summary h2') && panel.querySelector('summary .tpa-impl-hint'));
  assert.deepEqual([...panel.querySelectorAll('.tpa-impl-body > h3')].map(h => h.textContent), ['Excel functions', 'Excel use cases', 'Minitab navigation', 'Exam tips']);
  for (const t of panel.querySelectorAll('.tpa-impl-tease > span')) assert(words(t) < 30);
  const p = live();
  assert.equal(p.d.getElementById('tpa-impl-details').open, false);
  p.d.querySelector('a[href="#tpa-implementation"]').click();
  assert.equal(p.d.getElementById('tpa-impl-details').open, true);
  assert.equal(live('#tpa-minitab').d.getElementById('tpa-impl-details').open, true);
  const css = doc.getElementById('tpa-style').textContent;
  assert(css.includes('@keyframes lesson-tpa-nudge') && /prefers-reduced-motion:reduce\)\{[\s\S]*animation:none/.test(css));
});

test('every equation is LaTeX, typeset off-screen when it changes (guide 22)', async () => {
  const main = doc.querySelector('main').cloneNode(true);
  main.querySelectorAll('code').forEach(n => n.remove());
  assert(!/[÷×≈√]/.test(main.innerHTML), 'no plain-text math symbols in the lesson');
  assert(!/[÷×≈√]|\\u00d7|\\u00f7/.test(doc.getElementById('tpa-script').textContent), 'no plain-text math symbols in the script');
  for (const q of doc.querySelectorAll('.quiz-question')) assert(!/\d\s*[+=]\s*\d/.test(q.dataset.explanation.replace(/\\\([\s\S]*?\\\)/g, '')), q.dataset.explanation);
  // With the renderer present, the readout swaps in finished output and never shows raw TeX.
  const p = live();
  const seen = [];
  p.window.UpskillMath = { typeset: els => { els.forEach(el => { if (el.className === 'tpa-buffer') { seen.push(el.textContent); el.innerHTML = `<mjx-container>${seen.length}</mjx-container>`; } }); return Promise.resolve(); } };
  p.d.querySelector('[data-plan="units"]').click();
  p.d.querySelector('[data-plan="mix"]').click();
  assert(!p.text('tpa-eq').includes('120'), 'old equation stays until the new one is ready');
  await new Promise(r => setTimeout(r, 120));
  assert.deepEqual(seen, [`\\[ ${fracTex(180, 5, 36)} \\]`], 'only the latest equation is typeset');
  assert(p.d.querySelector('#tpa-eq mjx-container'));
  assert.equal(p.d.querySelectorAll('.tpa-buffer').length, 0);
});

test('visual-first text budget: short paragraphs, about 50 words a minute', () => {
  const main = doc.querySelector('main').cloneNode(true);
  main.querySelectorAll('table, svg, .tpa-math, .quiz-section, .related-lessons, .tpa-impl, .tpa-toc, #tpa-references').forEach(n => n.remove());
  const total = words(main);
  assert(total <= meta.estimated_minutes * 50, `${total} words`);
  for (const p of doc.querySelectorAll('main p')) if (!p.closest('.quiz-section')) assert(words(p) <= 60, p.textContent.slice(0, 60));
});

test('quiz: unanswered, wrong and all-correct submissions emit upskill-quiz-result', () => {
  const p = live();
  const events = [];
  p.d.addEventListener('upskill-quiz-result', e => events.push(e.detail));
  const submit = () => p.d.getElementById('quiz-submit').click();
  const questions = [...p.d.querySelectorAll('.quiz-question')];
  assert.equal(questions.length, 8);
  submit();
  assert.match(p.text('quiz-result'), /8 unanswered/);
  const choose = right => questions.forEach(q => { [...q.querySelectorAll('input')].find(i => (i.value === q.dataset.answer) === right).checked = true; });
  choose(false); submit();
  choose(true); submit();
  assert.deepEqual(events.map(e => ({ ...e })), [{ score: 0, total: 8 }, { score: 0, total: 8 }, { score: 8, total: 8 }]);
  // Answer key checked against independent arithmetic.
  const answer = i => parseFloat(questions[i].querySelector(`input[value="${questions[i].dataset.answer}"]`).parentElement.textContent);
  assert.deepEqual([0, 1, 3, 5, 7].map(answer), [throughput([20, 60], [1, 1]), throughput([20, 60], [3, 1]), throughput([20, 60], [3, 2]), Math.round((geometric([1.6, 0.9]) - 1) * 100), 20]);
});
