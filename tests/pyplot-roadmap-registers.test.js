const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { test } = require('node:test');

const root = resolve(__dirname, '..');
const directory = 'docs/upskillsprint-plotly';
const read = path => readFileSync(join(root, path), 'utf8');
const json = path => JSON.parse(read(join(directory, path)));
const roadmap = read(directory + '/ROADMAP.md');
const requirements = json('MASTER_REQUIREMENTS.json');
const dependencies = json('DEPENDENCY_MATRIX.json');
const registry = json('STATISTICAL_TOOL_REGISTRY.json');
const inventory = json('WORKSPACE_INVENTORY.json');
const manifest = json('baselines/2a01/manifest.json');
const ids = rows => rows.map(row => row.id);
const unique = values => assert.equal(new Set(values).size, values.length);
const hasFile = path => assert.ok(existsSync(join(root, path)), 'Missing ' + path);

test('register schema, roadmap coverage, evidence provenance and closure rules', () => {
  for (const register of [requirements, dependencies, registry, inventory]) {
    assert.equal(register.schemaVersion, 1);
    assert.match(register.baseline, /^[a-f0-9]{40}$/);
    assert.equal(register.baseline, manifest.revision);
  }
  const auditRows = [...roadmap.matchAll(/^\| ([ABC]\d{2}) \| (\w+) \| ([^|]+?) \|/gm)]
    .map(([,id,priority,acceptance]) => ({ id, priority: priority.toLowerCase(), acceptance }));
  assert.deepEqual(requirements.requirements.map(({ id, priority, acceptance }) => ({ id, priority, acceptance })), auditRows);
  const rows = [...requirements.requirements, ...requirements.gates, ...dependencies.nodes, ...registry.tools];
  unique(ids(rows));
  for (const row of rows) {
    assert.match(row.id, /^[A-Za-z0-9][A-Za-z0-9.-]+$/);
    assert.ok(['proposed', 'implemented', 'verified', 'externally-blocked', 'activated'].includes(row.status), row.id);
    assert.ok(row.evidence.length && row.evidence.every(key => Object.hasOwn(requirements.evidence, key)), row.id);
    assert.ok(row.acceptance || (row.roles && row.phase), row.id);
    if (row.status === 'verified' || row.status === 'activated') {
      assert.match(row.head, /^[a-f0-9]{40}$/);
      assert.ok(Number.isInteger(row.pr) && row.pr > 0);
      if (row.status === 'activated') assert.ok(row.ownerDisposition && row.activationEvidence);
    }
    if (row.status === 'externally-blocked') {
      assert.ok(row.accountableOwner);
      assert.ok(['consumer-blocking', 'external-qualification', 'activation-only'].includes(row.impact));
    }
  }
  for (const source of Object.values(requirements.evidence)) {
    if (source.startsWith('https://')) assert.doesNotThrow(() => new URL(source));
    else hasFile(source);
  }
});

test('package and phase graph is complete, traceable and acyclic', () => {
  const packages = [...roadmap.matchAll(/^\| (2[AB]\.\d{2}) \|/gm)].map(match => match[1]);
  const nodes = new Map(dependencies.nodes.map(node => [node.id, node]));
  const visited = new Set();
  const pending = new Set();
  function visit(id) {
    assert.ok(nodes.has(id), 'Unknown dependency ' + id);
    assert.ok(!pending.has(id), 'Dependency cycle at ' + id);
    if (visited.has(id)) return;
    pending.add(id);
    const node = nodes.get(id);
    unique(node.requires);
    for (const parent of node.requires) visit(parent);
    pending.delete(id);
    visited.add(id);
  }
  assert.deepEqual(ids(dependencies.nodes.filter(node => /^2[AB]\./.test(node.id))), packages);
  for (const id of nodes.keys()) visit(id);
  assert.ok(nodes.get('phase-2B').requires.includes('phase-2A'));
  assert.ok(nodes.get('phase-2B').requires.includes('phase-2'));
  assert.ok(nodes.get('phase-3').requires.includes('phase-2B'));
  for (const tool of registry.tools) {
    assert.ok(nodes.has('phase-' + tool.phase), tool.id);
    for (const parent of tool.requires) assert.ok(nodes.has(parent), tool.id);
    if (tool.status !== 'proposed') {
      hasFile(tool.fixture);
      hasFile(tool.schema);
      assert.ok(tool.renderer && tool.entry, tool.id);
    }
  }
});

test('current route, command, fixture, workflow and screenshot evidence maps to the checkout', async () => {
  const { isWorkspaceOperation } = await import('../pyplot/core/workspace-operations.mjs');
  const markup = read('pyplot/index.html');
  const navigation = markup.match(/<nav[^>]+aria-label="PyPlot workspace"[^]*?<\/nav>/)[0];
  const anchors = new Set([...navigation.matchAll(/href="#([^"]+)"/g)].map(match => match[1]));
  for (const route of inventory.routes) hasFile(route.source);
  for (const command of Object.values(inventory.commands)) {
    assert.ok(markup.includes('id="' + command.anchor + '"'));
    assert.ok(dependencies.nodes.some(node => node.id === command.package));
    for (const operation of command.operations) assert.ok(isWorkspaceOperation(operation), operation);
    assert.ok(command.modules.length > 0);
    for (const module of command.modules) hasFile(module);
    for (const fixture of command.fixtures) hasFile(fixture);
    anchors.delete(command.anchor);
  }
  assert.equal(anchors.size, 0, 'Unmapped workspace navigation');
  const workflowScripts = inventory.workflowFiles.flatMap(path =>
    [...read(path).matchAll(/\b(scripts\/[\w./-]+\.(?:mjs|py|sh))\b/g)].map(match => match[1]));
  assert.deepEqual(inventory.scripts, [...new Set(workflowScripts)].sort());
  for (const source of [...inventory.scripts, ...Object.values(inventory.sources)]) hasFile(source);
  hasFile(inventory.localBaseline.snapshot);
  assert.deepEqual(inventory.fixtures, readdirSync(join(root, 'scripts/pyplot-fixtures')).filter(file => file.endsWith('.mjs')).sort()
    .map(file => 'scripts/pyplot-fixtures/' + file));
  unique(manifest.captures.map(capture => capture.file));
  for (const capture of manifest.captures) {
    const bytes = readFileSync(join(root, directory, 'baselines/2a01', capture.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), capture.sha256);
    assert.equal(bytes.readUInt32BE(16), capture.viewport.width);
    assert.equal(bytes.readUInt32BE(20), capture.viewport.height);
  }
  for (const state of ['empty-workspace','populated-explorer','theme-preview']) {
    assert.deepEqual(manifest.captures.filter(capture => capture.state === state).map(capture => capture.viewport.width).sort((a,b)=>a-b),
      [390,1120,1600]);
  }
});
